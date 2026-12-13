const { Resend } = require("resend");
const supabase = require("../config/supabase");
const settings = require("../config/settings");
const { generateOrderPdf, absoluteImageUrl, siteUrl } = require("./pdfService");

const MAX_ATTEMPTS = 5;
const SHOP_NAME = "ElectroMart";

/* ---------- Resend client ---------- */

let resendClient = null;

function getResendClient() {
  if (!process.env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not set in the environment.");
  }

  if (!resendClient) {
    resendClient = new Resend(process.env.RESEND_API_KEY);
  }

  return resendClient;
}

/* ---------- formatting helpers ---------- */

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );

const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

const titleCase = (s) =>
  String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/(^|[\s\-'])([a-z])/g, (m, p, ch) => p + ch.toUpperCase());

const sentence = (s) => {
  const t = String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/_/g, " ");

  return t.charAt(0).toUpperCase() + t.slice(1);
};

const fmtDate = (d) =>
  new Date(d).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }) + " IST";

const PAYMENT_METHOD = {
  cod: "Cash on delivery",
  razorpay: "Online payment (Razorpay)",
};

const PAYMENT_STATUS = {
  paid: "Paid",
  cod_due: "Due on delivery",
  pending: "Pending",
  failed: "Failed",
  cancelled: "Cancelled",
  refund_pending: "Refund pending",
  refunded: "Refunded",
};

/* ---------- email templates ---------- */

const CONFIRMATION = {
  subject: "Order confirmed",
  badge: "Order confirmed",
  heading: (n) => `Thanks, ${n}. Your order is confirmed.`,
  note: "We are getting your order ready and will email you again when it ships.",
  progress: 1,
  attachPdf: true,
};

const CONTENT = {
  order_confirmation: CONFIRMATION,
  confirmed: CONFIRMATION,
  placed: CONFIRMATION,

  paid: {
    subject: "Payment received",
    badge: "Payment received",
    heading: (n) => `Thanks, ${n}. We received your payment.`,
    note: "Your payment was successful and your order is being prepared.",
    progress: 1,
  },

  shipped: {
    subject: "Your order has shipped",
    badge: "Shipped",
    heading: (n) => `Good news, ${n}. Your order is on its way.`,
    note: "It has been handed to our delivery partner.",
    progress: 3,
  },

  delivered: {
    subject: "Your order was delivered",
    badge: "Delivered",
    heading: (n) => `Delivered, ${n}. We hope you enjoy it.`,
    note: "Reply to this email if anything is wrong with your order.",
    progress: 4,
  },

  cancelled: {
    subject: "Your order was cancelled",
    badge: "Cancelled",
    heading: (n) => `${n}, your order has been cancelled.`,
    note: "Any payment you made will be refunded.",
    progress: 0,
    tone: "bad",
  },

  refund_confirmed: {
    subject: "Your refund is complete",
    badge: "Refund processed",
    heading: (n) => `${n}, your refund has been processed.`,
    note: "It can take a few days to show in your account.",
    progress: 0,
  },
};

const FALLBACK = {
  subject: "Order update",
  badge: "Order update",
  heading: (n) => `Hi ${n}, there is an update on your order.`,
  note: "",
  progress: 0,
};

/* ---------- load order data ---------- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function firstImage(row) {
  if (!row) return null;

  let imgs = row.images;

  if (typeof imgs === "string") {
    try {
      imgs = JSON.parse(imgs);
    } catch (_) {
      imgs = null;
    }
  }

  return row.image_url || (Array.isArray(imgs) && imgs[0]) || null;
}

// Adds image_path (for the PDF) and image_src (full link for the email)
// to each order item. Never throws: a missing photo must not block an email.
async function attachItemImages(order) {
  const items = order.order_items || [];

  if (!items.length) return;

  try {
    const ids = [...new Set(items.map((i) => i.product_id).filter(Boolean))];
    const names = [...new Set(items.map((i) => i.product_name).filter(Boolean))];

    const byId = new Map();
    const byName = new Map();

    const keep = (p) => {
      byId.set(String(p.id), p);
      byName.set(String(p.name || "").trim().toLowerCase(), p);
    };

    if (ids.length) {
      const r = await supabase
        .from("products")
        .select("id, name, image_url, images")
        .in("id", ids);
      (r.data || []).forEach(keep);
    }

    if (names.length) {
      const r = await supabase
        .from("products")
        .select("id, name, image_url, images")
        .in("name", names);
      (r.data || []).forEach(keep);
    }

    for (const i of items) {
      const row =
        byId.get(String(i.product_id)) ||
        byName.get(String(i.product_name || "").trim().toLowerCase());

      const imgPath = i.image_url || i.product_image || firstImage(row);

      i.image_path = imgPath || null;
      i.image_src = absoluteImageUrl(imgPath);
    }
  } catch (e) {
    console.warn("[email] could not load product images:", e.message);
  }
}

async function loadOrder(orderId, emailOverride) {
  const { data: order, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", orderId)
    .maybeSingle();

  if (error) throw error;

  if (!order) {
    throw new Error("Order not found: " + orderId);
  }

  await attachItemImages(order);

  let profile = null;

  if (order.user_id) {
    const r = await supabase
      .from("profiles")
      .select("full_name, email")
      .eq("id", order.user_id)
      .maybeSingle();

    profile = r.data;
  }

  const addr = order.shipping_address || {};

  const override =
    typeof emailOverride === "string" && EMAIL_RE.test(emailOverride.trim())
      ? emailOverride.trim()
      : null;

  // The address typed at checkout is the one the customer chose for THIS order.
  // Remember it the first time we see it, so shipped/delivered/refund emails
  // (sent later from the admin page without it) go to the same inbox.
  if (override && !addr.email) {
    const saved = await supabase
      .from("orders")
      .update({ shipping_address: { ...addr, email: override } })
      .eq("id", orderId);

    if (saved.error) {
      console.warn("[email] could not remember checkout email:", saved.error.message);
    }
  }

  const email = override || addr.email || (profile && profile.email);

  if (!email) {
    throw new Error("No customer email found for this order.");
  }

  const name = titleCase(
    (profile && profile.full_name) || addr.full_name || addr.name || "Customer",
  );

  return { order, email, name };
}

/* ---------- HTML email design ---------- */

const INK = "#10302D";
const MUTED = "#55696A";
const LINE = "#E3EAE9";
const SOFT = "#F3F7F6";
const ACCENT = "#A85A05";
const OK = "#1C7A4F";
const OK_SOFT = "#DDF1E6";
const BAD = "#A3362B";
const BAD_SOFT = "#F8E3E0";
const FONT = "Poppins,'Segoe UI',Arial,Helvetica,sans-serif";

function trackerHtml(done) {
  if (!done) return "";

  const steps = ["Confirmed", "Packed", "Shipped", "Delivered"];

  const cells = steps
    .map((s, i) => {
      const isDone = i < done;
      const isNow = i === done - 1;

      return `<td width="25%" style="padding:0 3px;vertical-align:top">
        <div style="height:5px;border-radius:3px;background:${isDone ? OK : LINE}"></div>
        <div class="stl" style="padding-top:8px;font-size:12px;line-height:1.3;white-space:nowrap;color:${isNow ? INK : isDone ? OK : MUTED};font-weight:${isNow ? 700 : 500}">${isDone ? "&#10003;&nbsp;" : ""}${s}</div>
      </td>`;
    })
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr>${cells}</tr></table>`;
}

function metaCell(label, valueHtml, last) {
  return `<td style="padding:14px 16px;vertical-align:top;${last ? "" : `border-right:1px solid ${LINE};`}">
    <div style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;font-weight:600;color:${MUTED};margin:0 0 5px">${label}</div>
    <div style="font-size:13.5px;font-weight:600;color:${INK};line-height:1.4">${valueHtml}</div>
  </td>`;
}

function cardCell(label, innerHtml) {
  return `<td class="col" width="49%" style="vertical-align:top;background:${SOFT};border-radius:12px;padding:16px 18px">
    <div style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;font-weight:600;color:${ACCENT};margin:0 0 8px">${label}</div>
    <div style="font-size:13.5px;line-height:1.7;color:${INK}">${innerHtml}</div>
  </td>`;
}

function buildHtml(order, name, c, type) {
  const a = order.shipping_address || {};

  const support = process.env.SUPPORT_EMAIL || settings.supportEmail || "";
  const site = siteUrl();

  const isBad = c.tone === "bad";
  const items = order.order_items || [];

  const icon = isBad ? "&#10005;" : type === "shipped" ? "&rarr;" : "&#10003;";

  const itemRows = items
    .map((i) => {
      const photo = i.image_src
        ? `<img src="${esc(i.image_src)}" alt="${esc(i.product_name)}" width="64" height="64" style="display:block;width:64px;height:64px;border-radius:10px;border:1px solid ${LINE};object-fit:cover;background:${SOFT}">`
        : `<div style="width:64px;height:64px;border-radius:10px;border:1px solid ${LINE};background:${SOFT}"></div>`;

      return `<tr>
        <td width="80" style="padding:14px 0;border-bottom:1px solid ${LINE};vertical-align:top">${photo}</td>
        <td style="padding:14px 8px 14px 0;border-bottom:1px solid ${LINE};font-size:14px;line-height:1.45;vertical-align:top">
          <b style="color:${INK}">${esc(i.product_name)}</b><br>
          <span style="color:${MUTED};font-size:12.5px">Qty ${esc(i.quantity)} &times; ${inr(i.unit_price)}</span>
        </td>
        <td style="padding:14px 0;border-bottom:1px solid ${LINE};text-align:right;font-size:14px;font-weight:600;white-space:nowrap;vertical-align:top">${inr(i.line_total)}</td>
      </tr>`;
    })
    .join("");

  const totalRow = (label, value) =>
    `<tr>
      <td style="padding:4px 0;color:${MUTED};font-size:14px">${label}</td>
      <td style="padding:4px 0;text-align:right;font-size:14px;font-weight:600">${value}</td>
    </tr>`;

  const totals = [
    totalRow("Subtotal", inr(order.subtotal)),
    Number(order.discount) > 0 ? totalRow("Discount", "- " + inr(order.discount)) : "",
    totalRow("Shipping", Number(order.shipping_charge) > 0 ? inr(order.shipping_charge) : "Free"),
    Number(order.tax) > 0 ? totalRow("Tax", inr(order.tax)) : "",
  ].join("");

  const showCod =
    order.payment_method === "cod" &&
    order.payment_status === "cod_due" &&
    ["order_confirmation", "confirmed", "placed", "shipped"].includes(type);

  const codBox = showCod
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr>
        <td style="background:#FBEBD6;border-radius:12px;padding:15px 18px;font-size:14px;line-height:1.55;color:${INK}">
          <b>Cash on delivery.</b> Please keep <b style="color:${ACCENT}">${inr(order.total)}</b> ready for the delivery partner when your order arrives.
        </td>
      </tr></table>`
    : "";

  const addrHtml = [
    `<b>${esc(titleCase(a.full_name || a.name || name))}</b>`,
    a.line1 ? esc(a.line1) : "",
    a.line2 ? esc(a.line2) : "",
    esc([a.city, [a.state, a.pincode].filter(Boolean).join(" ")].filter(Boolean).join(", ")),
    a.phone ? `Phone: ${esc(a.phone)}` : "",
  ]
    .filter(Boolean)
    .join("<br>");

  const payHtml = [
    `<b>${esc(PAYMENT_METHOD[order.payment_method] || sentence(order.payment_method))}</b>`,
    `Status: ${esc(PAYMENT_STATUS[order.payment_status] || sentence(order.payment_status))}`,
    `Order: ${esc(sentence(order.order_status))}`,
  ].join("<br>");

  const pdfNote = c.attachPdf
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr>
        <td style="border:1px dashed ${LINE};border-radius:10px;padding:12px 16px;font-size:13px;color:${MUTED}">
          Your order summary is attached: <b style="color:${INK}">Order-${esc(order.order_number)}.pdf</b>
        </td>
      </tr></table>`
    : "";

  const mailto = support
    ? `mailto:${esc(support)}?subject=${encodeURIComponent("Question about order " + order.order_number)}`
    : "";

  const helpBlock = support
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 0"><tr>
        <td align="center" style="border-top:1px solid ${LINE};padding:24px 0 4px">
          <div style="font-size:15px;font-weight:600;color:${INK};margin:0 0 4px">Need help with this order?</div>
          <div style="font-size:13px;color:${MUTED};margin:0 0 16px">Our team will get back to you as soon as possible.</div>
          <a href="${mailto}" style="display:inline-block;background:${INK};color:#FFFFFF;font-weight:600;font-size:14px;text-decoration:none;padding:12px 26px;border-radius:10px">Contact support</a>
        </td>
      </tr></table>`
    : "";

  const siteLink = site
    ? `<a href="${esc(site)}" style="color:${ACCENT};font-weight:600;text-decoration:none">Visit ${SHOP_NAME}</a> &nbsp;&middot;&nbsp; `
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<style>
@media only screen and (max-width:520px){
  .px{padding-left:18px!important;padding-right:18px!important}
  .col{display:block!important;width:100%!important;box-sizing:border-box!important}
  .gap{display:block!important;width:100%!important;height:12px!important}
  .hero{font-size:21px!important}
  .stl{font-size:10.5px!important}
  .mono{font-size:11.5px!important;letter-spacing:-.2px}
}
</style>
</head>

<body style="margin:0;padding:0;background:#EDF2F1;font-family:${FONT};color:#14201F;-webkit-text-size-adjust:100%">

<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">
${esc(c.heading(name))} Order ${esc(order.order_number)}. &nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDF2F1">
<tr>
<td align="center" style="padding:24px 12px">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border:1px solid ${LINE};border-radius:16px;overflow:hidden">

<tr>
<td class="px" style="background:${INK};padding:20px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr>
<td style="color:#F4F8F7;font-size:20px;font-weight:700">Electro<span style="color:#F2A33A">Mart</span></td>
<td align="right" style="color:#B7CBC9;font-size:12px;font-family:Consolas,Menlo,monospace">${esc(order.order_number)}</td>
</tr>
</table>
</td>
</tr>

<tr>
<td class="px" style="padding:30px 28px 30px">

<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px"><tr>
<td width="56" height="56" align="center" style="width:56px;height:56px;border-radius:28px;background:${isBad ? BAD_SOFT : OK_SOFT};color:${isBad ? BAD : OK};font-size:26px;font-weight:700;line-height:56px">${icon}</td>
</tr></table>

<h1 class="hero" style="margin:0 0 8px;font-size:25px;line-height:1.25;font-weight:700;color:${INK}">${esc(c.heading(name))}</h1>

<p style="margin:0;color:${MUTED};font-size:14.5px;line-height:1.65">${esc(c.note)}</p>

${trackerHtml(c.progress)}

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 26px;border:1px solid ${LINE};border-radius:12px">
<tr>
${metaCell("Order number", `<span class="mono" style="font-family:Consolas,Menlo,monospace;font-size:13px">${esc(order.order_number)}</span>`)}
${metaCell("Placed on", esc(fmtDate(order.created_at)))}
${metaCell("Total", `<span style="color:${ACCENT}">${inr(order.total)}</span>`, true)}
</tr>
</table>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 4px"><tr>
<td style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;font-weight:700;color:${MUTED}">Your items</td>
<td align="right" style="font-size:12px;color:${MUTED}">${items.length} ${items.length === 1 ? "item" : "items"}</td>
</tr></table>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE}">
${itemRows}
</table>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0 22px">
${totals}
<tr>
<td style="padding:12px 0 0;border-top:1px solid ${LINE};font-size:17px;font-weight:700;color:${INK}">Total</td>
<td style="padding:12px 0 0;border-top:1px solid ${LINE};font-size:19px;font-weight:700;text-align:right;color:${ACCENT}">${inr(order.total)}</td>
</tr>
</table>

${codBox}

<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${cardCell("Delivery address", addrHtml)}
<td class="gap" width="2%" style="font-size:0;line-height:0">&nbsp;</td>
${cardCell("Payment", payHtml)}
</tr></table>

${pdfNote}

${helpBlock}

</td>
</tr>

<tr>
<td class="px" style="background:${SOFT};border-top:1px solid ${LINE};padding:20px 28px;font-size:12px;line-height:1.7;color:${MUTED};text-align:center">
${siteLink}${SHOP_NAME}<br>
You received this email because you placed order ${esc(order.order_number)} on ${SHOP_NAME}.
</td>
</tr>

</table>
</td>
</tr>
</table>

</body>
</html>`;
}

/* ---------- send email using Brevo (HTTPS API, no domain needed) ---------- */

async function sendViaBrevo({ to, bcc, subject, html, attachments }) {
  const senderEmail = process.env.BREVO_SENDER_EMAIL || process.env.SHOP_EMAIL;

  if (!senderEmail) {
    throw new Error("BREVO_SENDER_EMAIL is not set in the environment.");
  }

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: SHOP_NAME, email: senderEmail },
      to: [{ email: to }],
      bcc: bcc ? [{ email: bcc }] : undefined,
      replyTo: process.env.SUPPORT_EMAIL
        ? { email: process.env.SUPPORT_EMAIL }
        : undefined,
      subject,
      htmlContent: html,
      attachment: attachments?.length
        ? attachments.map((a) => ({ name: a.filename, content: a.content }))
        : undefined,
    }),
  });

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(body.message || `Brevo error (HTTP ${res.status})`);
    // 4xx except 429 will never succeed on retry
    err.permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
    throw err;
  }

  return body;
}

/* ---------- send email using Resend ---------- */

async function sendMail(orderId, type, emailOverride) {
  let c = CONTENT[type];

  if (!c) {
    console.warn(
      `[email] unknown email type "${type}" for order ${orderId}; using generic text`,
    );

    c = FALLBACK;
  }

  const { order, email, name } = await loadOrder(orderId, emailOverride);

  let attachments;

  if (c.attachPdf) {
    try {
      const pdf = await generateOrderPdf(order, { email });

      attachments = [
        {
          filename: `Order-${order.order_number}.pdf`,
          content: pdf,
          contentType: "application/pdf",
        },
      ];
    } catch (e) {
      console.warn("[email] PDF attachment skipped:", e.message);
    }
  }

  const html = buildHtml(
    order,
    name.split(" ")[0] || name,
    attachments ? c : { ...c, attachPdf: false },
    type,
  );

  // Attachment content as Base64 (both Resend and Brevo expect this).
  const resendAttachments = attachments?.map((file) => ({
    filename: file.filename,

    content: Buffer.isBuffer(file.content)
      ? file.content.toString("base64")
      : Buffer.from(file.content).toString("base64"),

    contentType: file.contentType || "application/octet-stream",
  }));

  const bccAddress =
    c === CONFIRMATION && process.env.SHOP_EMAIL
      ? process.env.SHOP_EMAIL
      : undefined;

  if (process.env.BREVO_API_KEY) {
    return sendViaBrevo({
      to: email,
      bcc: bccAddress,
      subject: `${c.subject}: ${order.order_number}`,
      html,
      attachments: resendAttachments,
    });
  }

  const resend = getResendClient();

  const { data, error } = await resend.emails.send({
    from: process.env.EMAIL_FROM || `${SHOP_NAME} <onboarding@resend.dev>`,

    to: [email],

    bcc:
      c === CONFIRMATION && process.env.SHOP_EMAIL
        ? [process.env.SHOP_EMAIL]
        : undefined,

    replyTo: process.env.SUPPORT_EMAIL || undefined,

    subject: `${c.subject}: ${order.order_number}`,

    html,

    attachments: resendAttachments,
  });

  if (error) {
    const err = new Error(error.message || "Resend could not send the email.");
    // 4xx (except 429 rate limit) will never succeed on retry,
    // e.g. sandbox sender / unverified domain / invalid address.
    err.permanent = [400, 401, 403, 422].includes(Number(error.statusCode));
    throw err;
  }

  return data;
}

/* ---------- notification log ---------- */

async function findRow(orderId, type) {
  const { data } = await supabase
    .from("notifications")
    .select("*")
    .eq("order_id", orderId)
    .eq("type", type)
    .maybeSingle();

  return data || null;
}

async function saveRow(existing, orderId, type, patch) {
  const row = {
    ...patch,
    updated_at: new Date().toISOString(),
  };

  const res = existing
    ? await supabase.from("notifications").update(row).eq("id", existing.id)
    : await supabase.from("notifications").insert({
        order_id: orderId,
        type,
        ...row,
      });

  if (res.error) {
    console.warn("[email] could not save notification log:", res.error.message);
  }
}

/* ---------- notify ---------- */

async function notify(orderId, type, emailOverride) {
  const existing = await findRow(orderId, type);

  if (existing && existing.status === "sent") {
    return {
      ok: true,
      skipped: true,
    };
  }

  const attempts = ((existing && existing.attempts) || 0) + 1;

  try {
    await sendMail(orderId, type, emailOverride);

    await saveRow(existing, orderId, type, {
      status: "sent",
      attempts,
      last_error: null,
    });

    return { ok: true };
  } catch (e) {
    console.warn("[email] send failed:", e.message);

    await saveRow(existing, orderId, type, {
      status: "failed",
      // permanent errors jump to the max so retryFailed() skips them
      attempts: e.permanent ? MAX_ATTEMPTS : attempts,
      last_error: String(e.message).slice(0, 500),
    });

    return {
      ok: false,
      error: e.message,
    };
  }
}

/* ---------- fire and forget ---------- */

function notifyLater(orderId, type, emailOverride) {
  setImmediate(() =>
    notify(orderId, type, emailOverride).catch((e) =>
      console.warn("[email]", e.message),
    ),
  );
}

/* ---------- retry failed emails ---------- */

async function retryFailed() {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, order_id, type, attempts")
    .neq("status", "sent")
    .lt("attempts", MAX_ATTEMPTS)
    .limit(20);

  if (error) throw error;

  const results = [];

  for (const n of data || []) {
    const r = await notify(n.order_id, n.type);

    results.push({
      id: n.id,
      order_id: n.order_id,
      type: n.type,
      ok: r.ok,
    });
  }

  return results;
}

/* ---------- exports ---------- */

module.exports = {
  notify,
  notifyLater,
  retryFailed,
  sendNow: notify,
  buildHtml,
  CONTENT,
};
