const { Resend } = require("resend");
const supabase = require("../config/supabase");
const settings = require("../config/settings");
const { generateOrderPdf } = require("./pdfService");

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

  const email = override || (profile && profile.email) || addr.email;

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

function kv(label, valueHtml) {
  return `<tr>
    <td style="padding:4px 0;color:${MUTED};font-size:14px">${esc(label)}</td>
    <td style="padding:4px 0;text-align:right;font-weight:600;font-size:14px">${valueHtml}</td>
  </tr>`;
}

function trackerHtml(done) {
  if (!done) return "";

  const steps = ["Confirmed", "Packed", "Shipped", "Delivered"];

  const cells = steps
    .map((s, i) => {
      const on = i < done;

      return `<td width="25%" style="padding:0 3px">
        <div style="height:4px;border-radius:2px;background:${on ? OK : LINE}"></div>
        <div style="padding-top:6px;font-size:12px;color:${on ? INK : MUTED};font-weight:${on ? 600 : 400}">${s}</div>
      </td>`;
    })
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr>${cells}</tr></table>`;
}

function buildHtml(order, name, c, type) {
  const a = order.shipping_address || {};

  const support = process.env.SUPPORT_EMAIL || settings.supportEmail || "";

  const isBad = c.tone === "bad";

  const itemRows = (order.order_items || [])
    .map(
      (i) => `<tr>
        <td style="padding:12px 0;border-bottom:1px solid ${LINE};font-size:14px">
          <b>${esc(i.product_name)}</b><br>
          <span style="color:${MUTED};font-size:12px">Qty ${esc(i.quantity)}</span>
        </td>
        <td style="padding:12px 0;border-bottom:1px solid ${LINE};text-align:right;font-size:14px;white-space:nowrap">${inr(i.line_total)}</td>
      </tr>`,
    )
    .join("");

  const totals = [
    kv("Subtotal", inr(order.subtotal)),

    Number(order.discount) > 0
      ? kv("Discount", "- " + inr(order.discount))
      : "",

    kv(
      "Shipping",
      Number(order.shipping_charge) > 0 ? inr(order.shipping_charge) : "Free",
    ),

    Number(order.tax) > 0 ? kv("Tax", inr(order.tax)) : "",
  ].join("");

  const showCod =
    order.payment_method === "cod" &&
    order.payment_status === "cod_due" &&
    ["order_confirmation", "confirmed", "placed", "shipped"].includes(type);

  const codBox = showCod
    ? `<div style="background:#FBEBD6;border-radius:8px;padding:14px 18px;margin:0 0 22px;font-size:14px;color:${INK}">
        Pay <b style="color:${ACCENT}">${inr(order.total)}</b> in cash to the delivery partner when your order arrives. Please keep the exact amount ready.
      </div>`
    : "";

  const addrLines = [
    titleCase(a.full_name || a.name || name),
    a.line1,
    a.line2,
    [a.city, [a.state, a.pincode].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(", "),
    a.phone ? `Phone: ${a.phone}` : null,
  ]
    .filter(Boolean)
    .map(esc)
    .join("<br>");

  const pdfNote = c.attachPdf
    ? `<div style="border:1px dashed ${LINE};border-radius:8px;padding:12px 14px;margin:0 0 22px;font-size:13px;color:${MUTED}">
        <b style="color:${INK}">Order-${esc(order.order_number)}.pdf</b> is attached to this email.
      </div>`
    : "";

  const supportHtml = support
    ? `Questions about your order? Write to <a href="mailto:${esc(support)}" style="color:${ACCENT};font-weight:600">${esc(support)}</a> and quote your order number.`
    : "Questions about your order? Reply to this email and quote your order number.";

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
</head>

<body style="margin:0;padding:0;background:#EDF2F1;font-family:${FONT};color:#14201F">

<div style="display:none;max-height:0;overflow:hidden;opacity:0">
${esc(c.heading(name))} Order ${esc(order.order_number)}.
</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDF2F1">
<tr>
<td align="center" style="padding:24px 12px">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border:1px solid ${LINE};border-radius:10px;overflow:hidden">

<tr>
<td style="background:${INK};padding:18px 26px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr>
<td style="color:#F4F8F7;font-size:19px;font-weight:700">
Electro<span style="color:#F2A33A">Mart</span>
</td>
<td align="right" style="color:#F4F8F7;font-size:12px;font-family:Consolas,Menlo,monospace">
${esc(order.order_number)}
</td>
</tr>
</table>
</td>
</tr>

<tr>
<td style="padding:26px">

<span style="display:inline-block;background:${isBad ? BAD_SOFT : OK_SOFT};color:${isBad ? BAD : OK};font-weight:600;font-size:12px;letter-spacing:.06em;text-transform:uppercase;padding:5px 10px;border-radius:999px">
${esc(c.badge)}
</span>

<h1 style="margin:12px 0 6px;font-size:22px;line-height:1.3;font-weight:600">
${esc(c.heading(name))}
</h1>

<p style="margin:0 0 22px;color:${MUTED};font-size:14px;line-height:1.6">
${esc(c.note)}
</p>

${trackerHtml(c.progress)}

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SOFT};border-radius:8px;margin:0 0 22px">
<tr>
<td style="padding:14px 18px">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0">

${kv("Order number", `<span style="font-family:Consolas,Menlo,monospace;font-size:13px">${esc(order.order_number)}</span>`)}

${kv("Order date", esc(fmtDate(order.created_at)))}

${kv("Payment method", esc(PAYMENT_METHOD[order.payment_method] || sentence(order.payment_method)))}

${kv("Payment status", esc(PAYMENT_STATUS[order.payment_status] || sentence(order.payment_status)))}

${kv("Order status", esc(sentence(order.order_status)))}

</table>
</td>
</tr>
</table>

<div style="font-size:11px;letter-spacing:.09em;text-transform:uppercase;font-weight:600;color:${MUTED};margin:0 0 6px">
Items
</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE}">
${itemRows}
</table>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:10px 0 22px">
${totals}

<tr>
<td style="padding:10px 0 0;border-top:1px solid ${LINE};font-size:16px;font-weight:700">
Total
</td>
<td style="padding:10px 0 0;border-top:1px solid ${LINE};font-size:16px;font-weight:700;text-align:right">
${inr(order.total)}
</td>
</tr>
</table>

${codBox}

<div style="font-size:11px;letter-spacing:.09em;text-transform:uppercase;font-weight:600;color:${MUTED};margin:0 0 6px">
Delivery address
</div>

<p style="margin:0 0 22px;font-size:14px;line-height:1.7">
${addrLines}
</p>

${pdfNote}

</td>
</tr>

<tr>
<td style="background:${SOFT};border-top:1px solid ${LINE};padding:18px 26px;font-size:12.5px;line-height:1.6;color:${MUTED}">
${supportHtml}<br>${SHOP_NAME}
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
