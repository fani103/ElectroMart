const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const settings = require("../config/settings");

// NOTE: PDFKit's built-in Helvetica has no rupee glyph, so amounts are printed as "Rs."
const money = (n) =>
  `Rs. ${Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtDate = (d) =>
  new Date(d).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }) + " IST";

const sentence = (s) => {
  const t = String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function paymentLabel(o) {
  const method =
    o.payment_method === "cod"
      ? "Cash on delivery"
      : "Online payment (Razorpay)";
  const status =
    {
      paid: "Paid",
      cod_due: "Payment due on delivery",
      pending: "Pending",
      failed: "Failed",
      cancelled: "Cancelled",
      refund_pending: "Refund pending",
      refunded: "Refunded",
    }[o.payment_status] || sentence(o.payment_status);
  return { method, status };
}

/* ---------- product image helpers (shared with emailService) ---------- */

// Same folder the server serves with express.static (see server.js).
function frontendDir() {
  const backendDir = path.resolve(__dirname, "..", "..");
  return path.resolve(backendDir, process.env.FRONTEND_DIR || "../frontend");
}

// Public address of the site, used to turn "images/14.1.jpg" into a full link.
function siteUrl() {
  const raw =
    process.env.SITE_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    String(process.env.FRONTEND_URLS || process.env.FRONTEND_URL || "").split(
      ",",
    )[0];
  return String(raw || "")
    .trim()
    .replace(/\/+$/, "");
}

function absoluteImageUrl(p) {
  if (!p) return null;
  const s = String(p).trim();
  if (/^https?:\/\//i.test(s)) return s;
  const base = siteUrl();
  if (!base || !/^https?:\/\//i.test(base)) return null;
  const rel = s
    .replace(/^\/+/, "")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return `${base}/${rel}`;
}

// PDFKit only reads JPEG and PNG. Convert anything else (webp, avif, gif) to PNG.
async function toPdfKitImage(buf) {
  if (!buf) return null;
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50;
  if (isJpg || isPng) return buf;
  try {
    const sharp = require("sharp"); // npm install sharp
    return await sharp(buf).png().toBuffer();
  } catch (_) {
    return null;
  }
}

// Returns a Buffer or null. Never throws.
async function loadImageBuffer(p) {
  return toPdfKitImage(await loadRawImage(p));
}

async function loadRawImage(p) {
  if (!p) return null;
  const s = String(p).trim();

  try {
    if (!/^https?:\/\//i.test(s)) {
      const root = frontendDir();
      const file = path.resolve(root, s.replace(/^\/+/, ""));
      if (file.startsWith(root + path.sep)) {
        try {
          return await fs.promises.readFile(file);
        } catch (_) {
          /* not on disk, fall through to the public URL */
        }
      }
    }

    const url = absoluteImageUrl(s);
    if (!url || typeof fetch !== "function") return null;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length <= 3 * 1024 * 1024 ? buf : null;
    } finally {
      clearTimeout(timer);
    }
  } catch (_) {
    return null;
  }
}

// Finds the product photo path on an order item, whatever the column is called.
// Order of preference: saved snapshot, then the joined product row.
function itemImagePath(it) {
  const prod = it.products || it.product || {};
  const firstOfImages = Array.isArray(prod.images) ? prod.images[0] : null;
  return (
    it.image_path ||
    it.image_url ||
    it.image ||
    prod.image_url ||
    firstOfImages ||
    null
  );
}

/* ---------- PDF ---------- */

// "Graphite & Volt": warm paper, graphite ink, one electric-lime highlight.
const INK = "#12172B"; // graphite: text only (no dark fills anywhere)
const MUTED = "#566074"; // warm grey: secondary text
const LINE = "#E3E7F0"; // stone: borders and dividers
const SOFT = "#F3F6FF"; // paper: card backgrounds
const VOLT = "#2B4EFF"; // electric lime: highlights (always with graphite text)
const CORAL = "#C23B1F"; // warm red: amounts that need attention (cash due)

// Builds the order confirmation PDF from TRUSTED saved order data. Returns a Buffer.
async function generateOrderPdf(order, customer) {
  const items = order.order_items || [];
  const images = await Promise.all(
    items.map((it) => loadImageBuffer(itemImagePath(it))),
  );

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 40,
      bufferPages: true,
      info: { Title: `Order ${order.order_number}`, Author: "ElectroMart" },
    });

    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    try {
      const L = 40;
      const R = 555;
      const W = R - L;
      const a = order.shipping_address || {};
      const pay = paymentLabel(order);

      // small lime square used in front of every section label
      const marker = (mx, my) =>
        doc.rect(mx, my, 5.5, 5.5).lineWidth(0.6).fillAndStroke(VOLT, INK);

      /* ----- header (light) ----- */
      doc.rect(0, 0, 595, 8).fill(VOLT);

      // logo: "Mart" sits on a lime highlight
      doc.font("Helvetica-Bold").fontSize(25);
      const wElectro = doc.widthOfString("Electro");
      const wMart = doc.widthOfString("Mart");
      doc.fillColor(INK).text("Electro", L, 30, { lineBreak: false });
      doc.roundedRect(L + wElectro + 1, 27, wMart + 10, 32, 6).fill(VOLT);
      doc
        .fillColor("#FFFFFF")
        .text("Mart", L + wElectro + 6, 30, { lineBreak: false });

      doc
        .fillColor(MUTED)
        .font("Helvetica")
        .fontSize(8.5)
        .text("ORDER CONFIRMATION", L, 66, { characterSpacing: 1.6 });

      // status pill (top right)
      const pillText = sentence(
        order.order_status || "confirmed",
      ).toUpperCase();
      doc.font("Helvetica-Bold").fontSize(8);
      const pillW = doc.widthOfString(pillText, { characterSpacing: 1 }) + 24;
      doc
        .roundedRect(R - pillW, 34, pillW, 22, 11)
        .lineWidth(0.7)
        .fillAndStroke(VOLT, INK);
      doc
        .fillColor("#FFFFFF")
        .text(pillText, R - pillW, 41, {
          width: pillW,
          align: "center",
          characterSpacing: 1,
        });

      doc.moveTo(L, 86).lineTo(R, 86).strokeColor(LINE).lineWidth(0.8).stroke();

      /* ----- title ----- */
      let y = 100;
      const firstName = String(a.full_name || a.name || "").trim().split(/\s+/)[0];
      doc
        .fillColor(INK)
        .font("Helvetica-Bold")
        .fontSize(20)
        .text(firstName ? `Thank you, ${firstName}!` : "Thank you for your order", L, y);
      y += 24;
      doc
        .fillColor(MUTED)
        .font("Helvetica")
        .fontSize(10)
        .text(
          "Your order is confirmed and we are getting it ready. We will email you at every step.",
          L,
          y,
          { width: W },
        );
      y += 26;

      /* ----- at-a-glance strip ----- */
      const stripH = 50;
      doc
        .roundedRect(L, y, W, stripH, 10)
        .lineWidth(0.8)
        .strokeColor(LINE)
        .fillAndStroke("#FFFFFF", LINE);

      const cells = [
        { label: "ORDER NUMBER", value: order.order_number, mono: true },
        { label: "PLACED ON", value: fmtDate(order.created_at) },
        { label: "ORDER TOTAL", value: money(order.total), strong: true },
      ];
      const cw = W / cells.length;

      cells.forEach((c, i) => {
        const cx = L + i * cw;
        if (i > 0)
          doc
            .moveTo(cx, y + 10)
            .lineTo(cx, y + stripH - 10)
            .strokeColor(LINE)
            .lineWidth(0.8)
            .stroke();
        doc
          .fillColor(MUTED)
          .font("Helvetica-Bold")
          .fontSize(7.5)
          .text(c.label, cx + 16, y + 11, {
            width: cw - 24,
            characterSpacing: 1,
          });
        if (c.strong) {
          doc.font("Helvetica-Bold").fontSize(10.5);
          const hw = doc.widthOfString(String(c.value)) + 10;
          doc.roundedRect(cx + 11, y + 23, hw, 19, 5).fill(VOLT);
        }
        doc
          .fillColor(c.strong ? "#FFFFFF" : INK)
          .font(c.mono ? "Courier-Bold" : "Helvetica-Bold")
          .fontSize(c.mono ? 11 : 10.5)
          .text(String(c.value), cx + 16, y + 26, {
            width: cw - 24,
            lineBreak: false,
          });
      });
      y += stripH + 12;

      /* ----- info cards ----- */
      const gap = 14;
      const cardW = (W - gap) / 2;
      const pad = 14;

      const addrLines = [
        a.full_name || a.name,
        a.line1,
        a.line2,
        [a.city, [a.state, a.pincode].filter(Boolean).join(" ")]
          .filter(Boolean)
          .join(", "),
        a.phone ? `Phone: ${a.phone}` : null,
        customer && customer.email ? `Email: ${customer.email}` : null,
      ].filter(Boolean);

      const payLines = [`Method: ${pay.method}`, `Status: ${pay.status}`];
      if (order.payment_method === "razorpay" && order.razorpay_payment_id) {
        payLines.push(`Razorpay ref: ${order.razorpay_payment_id}`);
      }

      const addrText = addrLines.join("\n");
      const payText = payLines.join("\n");

      doc.font("Helvetica").fontSize(10);
      const hA = doc.heightOfString(addrText, {
        width: cardW - pad * 2,
        lineGap: 2,
      });
      const hP = doc.heightOfString(payText, {
        width: cardW - pad * 2,
        lineGap: 2,
      });
      const cardH = Math.max(hA, hP) + pad * 2 + 18;

      const drawCard = (x, label, text) => {
        doc.roundedRect(x, y, cardW, cardH, 10).fill(SOFT);
        marker(x + pad, y + pad + 1);
        doc
          .fillColor(INK)
          .font("Helvetica-Bold")
          .fontSize(8)
          .text(label, x + pad + 12, y + pad, { characterSpacing: 1.2 });
        doc
          .fillColor(INK)
          .font("Helvetica")
          .fontSize(10)
          .text(text, x + pad, y + pad + 16, {
            width: cardW - pad * 2,
            lineGap: 2,
          });
      };

      drawCard(L, "DELIVERY ADDRESS", addrText);
      drawCard(L + cardW + gap, "PAYMENT", payText);
      y += cardH + 12;

      /* ----- cash on delivery notice ----- */
      const isCod =
        order.payment_method === "cod" && order.payment_status === "cod_due";

      if (isCod) {
        doc.roundedRect(L, y, W, 36, 10).fill("#FFF1C9");
        doc.rect(L, y + 8, 3.5, 20).fill(CORAL);
        doc
          .fillColor(INK)
          .font("Helvetica")
          .fontSize(10)
          .text("Pay on delivery: please keep exactly ", L + 14, y + 13, {
            continued: true,
          })
          .font("Helvetica-Bold")
          .fillColor(CORAL)
          .text(money(order.total), { continued: true })
          .font("Helvetica")
          .fillColor(INK)
          .text(" ready for the delivery partner.");
        y += 52;
      }

      /* ----- items table ----- */
      const col = { img: L, name: L + 74, qty: 340, unit: 372, total: 462 };
      const nameW = col.qty - 8 - col.name;
      const unitW = 84;
      const totalW = R - col.total;

      const tableHeader = () => {
        doc.roundedRect(L, y - 7, W, 24, 6).fill(SOFT);
        doc
          .fillColor(MUTED)
          .font("Helvetica-Bold")
          .fontSize(8)
          .text("ITEM", col.name, y, { characterSpacing: 1 })
          .text("QTY", col.qty, y, {
            width: 28,
            align: "center",
            characterSpacing: 1,
          })
          .text("PRICE", col.unit, y, {
            width: unitW,
            align: "right",
            characterSpacing: 1,
          })
          .text("TOTAL", col.total, y, {
            width: totalW,
            align: "right",
            characterSpacing: 1,
          });
        y += 24;
      };

      tableHeader();

      items.forEach((it, idx) => {
        doc.font("Helvetica-Bold").fontSize(10.5);
        const nameH = doc.heightOfString(String(it.product_name || ""), {
          width: nameW,
        });
        const rowH = Math.max(70, nameH + 16);

        if (y + rowH > 760) {
          doc.addPage();
          y = 40;
          tableHeader();
        }

        // photo
        const box = 60;
        doc
          .roundedRect(col.img, y + 2, box, box, 6)
          .lineWidth(0.8)
          .strokeColor(LINE)
          .fillAndStroke(SOFT, LINE);

        let drawn = false;
        if (images[idx]) {
          try {
            doc.image(images[idx], col.img + 3, y + 5, {
              fit: [box - 6, box - 6],
              align: "center",
              valign: "center",
            });
            drawn = true;
          } catch (_) {
            drawn = false; // unsupported format (e.g. webp): keep the grey box
          }
        }
        if (!drawn) {
          doc
            .fillColor(MUTED)
            .font("Helvetica-Bold")
            .fontSize(16)
            .text(
              String(it.product_name || "?")
                .charAt(0)
                .toUpperCase(),
              col.img,
              y + 2 + box / 2 - 9,
              {
                width: box,
                align: "center",
              },
            );
        }

        // text columns
        doc
          .fillColor(INK)
          .font("Helvetica-Bold")
          .fontSize(10.5)
          .text(String(it.product_name || ""), col.name, y + 4, {
            width: nameW,
          });

        doc.fillColor(INK).font("Helvetica").fontSize(10);
        doc.text(String(it.quantity), col.qty, y + 4, {
          width: 28,
          align: "center",
        });
        doc.text(money(it.unit_price), col.unit, y + 4, {
          width: unitW,
          align: "right",
        });
        doc
          .font("Helvetica-Bold")
          .text(money(it.line_total), col.total, y + 4, {
            width: totalW,
            align: "right",
          });

        y += rowH;
        doc
          .moveTo(L, y - 6)
          .lineTo(R, y - 6)
          .strokeColor(LINE)
          .lineWidth(0.6)
          .stroke();
      });

      /* ----- totals ----- */
      if (y > 670) {
        doc.addPage();
        y = 40;
      }
      y += 6;

      const tx = 340;
      const tw = R - tx;
      const row = (label, val, color) => {
        doc
          .fillColor(MUTED)
          .font("Helvetica")
          .fontSize(10)
          .text(label, tx, y, { width: 100 });
        doc
          .fillColor(color || INK)
          .text(val, tx + 100, y, { width: tw - 100, align: "right" });
        y += 16;
      };

      row("Subtotal", money(order.subtotal));
      if (Number(order.discount) > 0)
        row("Discount", `- ${money(order.discount)}`);
      row(
        "Shipping",
        Number(order.shipping_charge) > 0
          ? money(order.shipping_charge)
          : "Free",
        Number(order.shipping_charge) > 0 ? INK : "#1E8E5A",
      );
      if (Number(order.tax) > 0) row("Tax", money(order.tax));

      y += 4;
      doc.roundedRect(tx - 10, y, tw + 10, 34, 8).fill(VOLT);
      doc
        .fillColor("#FFFFFF")
        .font("Helvetica-Bold")
        .fontSize(11)
        .text("TOTAL", tx + 4, y + 12, { width: 90 });
      doc
        .fillColor("#FFFFFF")
        .fontSize(14)
        .text(money(order.total), tx + 90, y + 10, {
          width: tw - 100,
          align: "right",
        });
      y += 34 + 14;

      /* ----- what happens next ----- */
      const steps = [
        ["We pack it", "Every item is checked and packed with care."],
        ["It ships", "You get an email the moment it leaves us."],
        [
          "It arrives",
          isCod
            ? `Pay ${money(order.total)} in cash on delivery.`
            : "Unbox it and enjoy your purchase.",
        ],
      ];

      if (y + 100 > 780) {
        doc.addPage();
        y = 40;
      }

      marker(L, y + 1);
      doc
        .fillColor(INK)
        .font("Helvetica-Bold")
        .fontSize(8)
        .text("WHAT HAPPENS NEXT", L + 12, y, { characterSpacing: 1.2 });
      y += 16;

      const sw = (W - 24) / 3;
      steps.forEach((st, i) => {
        const sx = L + i * (sw + 12);
        doc
          .circle(sx + 10, y + 10, 10)
          .lineWidth(0.7)
          .fillAndStroke(VOLT, INK);
        doc
          .fillColor("#FFFFFF")
          .font("Helvetica-Bold")
          .fontSize(9)
          .text(String(i + 1), sx, y + 6.5, {
            width: 20,
            align: "center",
            lineBreak: false,
          });
        doc
          .fillColor(INK)
          .font("Helvetica-Bold")
          .fontSize(9.5)
          .text(st[0], sx + 28, y + 3, { width: sw - 30 });
        doc
          .fillColor(MUTED)
          .font("Helvetica")
          .fontSize(8.5)
          .text(st[1], sx + 28, y + 17, { width: sw - 30 });
      });
      y += 46;

      /* ----- support & policies ----- */
      const pol = settings.policies || {};
      const notes = [
        settings.supportEmail ? `Need help? Write to ${settings.supportEmail}` : null,
        pol.cancellation ? `Cancellation: ${pol.cancellation}` : null,
        pol.returns ? `Returns: ${pol.returns}` : null,
        "This is an order confirmation, not a tax invoice.",
      ]
        .filter(Boolean)
        .join("\n");

      doc.font("Helvetica").fontSize(9);
      const notesH = doc.heightOfString(notes, { width: W, lineGap: 1.5 }) + 28;
      if (y + notesH > 806) {
        doc.addPage();
        y = 40;
      }

      doc.moveTo(L, y).lineTo(R, y).strokeColor(LINE).lineWidth(0.8).stroke();
      y += 12;
      marker(L, y + 1);
      doc
        .fillColor(INK)
        .font("Helvetica-Bold")
        .fontSize(8)
        .text("SUPPORT & POLICIES", L + 12, y, { characterSpacing: 1.2 });
      y += 14;
      doc
        .fillColor(MUTED)
        .font("Helvetica")
        .fontSize(9)
        .text(notes, L, y, { width: W, lineGap: 1.5 });

      /* ----- footer on every page ----- */
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        doc.page.margins.bottom = 0; // lets the footer sit near the page edge without creating a blank extra page
        doc
          .fillColor(MUTED)
          .font("Helvetica")
          .fontSize(8)
          .text(
            `ElectroMart  |  ${order.order_number}  |  Page ${i + 1} of ${range.count}`,
            L,
            810,
            {
              width: W,
              align: "center",
              lineBreak: false,
            },
          );
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = {
  generateOrderPdf,
  paymentLabel,
  absoluteImageUrl,
  loadImageBuffer,
  siteUrl,
};
