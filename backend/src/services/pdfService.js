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
  const method = o.payment_method === "cod" ? "Cash on delivery" : "Online payment (Razorpay)";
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
    String(process.env.FRONTEND_URLS || process.env.FRONTEND_URL || "").split(",")[0];
  return String(raw || "").trim().replace(/\/+$/, "");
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

// Returns a Buffer or null. Never throws.
async function loadImageBuffer(p) {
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

/* ---------- PDF ---------- */

const INK = "#10302D";
const MUTED = "#55696A";
const LINE = "#E3EAE9";
const SOFT = "#F3F7F6";
const ACCENT = "#A85A05";
const AMBER = "#F2A33A";

// Builds the order confirmation PDF from TRUSTED saved order data. Returns a Buffer.
async function generateOrderPdf(order, customer) {
  const items = order.order_items || [];
  const images = await Promise.all(items.map((it) => loadImageBuffer(it.image_path)));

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

      /* ----- header band ----- */
      doc.rect(0, 0, 595, 92).fill(INK);

      doc
        .fillColor("#F4F8F7")
        .font("Helvetica-Bold")
        .fontSize(25)
        .text("Electro", L, 28, { continued: true })
        .fillColor(AMBER)
        .text("Mart");

      doc
        .fillColor("#B7CBC9")
        .font("Helvetica")
        .fontSize(8.5)
        .text("ORDER CONFIRMATION", L, 62, { characterSpacing: 1.6 });

      doc
        .fillColor("#F4F8F7")
        .font("Courier-Bold")
        .fontSize(12)
        .text(order.order_number, 300, 30, { width: R - 300, align: "right" });

      doc
        .fillColor("#B7CBC9")
        .font("Helvetica")
        .fontSize(9)
        .text(fmtDate(order.created_at), 300, 50, { width: R - 300, align: "right" });

      /* ----- title ----- */
      let y = 116;
      doc.fillColor(INK).font("Helvetica-Bold").fontSize(18).text("Thank you for your order", L, y);
      y += 26;
      doc
        .fillColor(MUTED)
        .font("Helvetica")
        .fontSize(10)
        .text("Here is a summary of your purchase. We will email you again when it ships.", L, y, { width: W });
      y += 30;

      /* ----- info cards ----- */
      const gap = 14;
      const cardW = (W - gap) / 2;
      const pad = 14;

      const addrLines = [
        a.full_name || a.name,
        a.line1,
        a.line2,
        [a.city, [a.state, a.pincode].filter(Boolean).join(" ")].filter(Boolean).join(", "),
        a.phone ? `Phone: ${a.phone}` : null,
        customer && customer.email ? `Email: ${customer.email}` : null,
      ].filter(Boolean);

      const payLines = [
        `Method: ${pay.method}`,
        `Payment: ${pay.status}`,
        `Order status: ${sentence(order.order_status)}`,
      ];
      if (order.payment_method === "razorpay" && order.razorpay_payment_id) {
        payLines.push(`Razorpay ref: ${order.razorpay_payment_id}`);
      }

      const addrText = addrLines.join("\n");
      const payText = payLines.join("\n");

      doc.font("Helvetica").fontSize(10);
      const hA = doc.heightOfString(addrText, { width: cardW - pad * 2, lineGap: 2 });
      const hP = doc.heightOfString(payText, { width: cardW - pad * 2, lineGap: 2 });
      const cardH = Math.max(hA, hP) + pad * 2 + 18;

      const drawCard = (x, label, text) => {
        doc.roundedRect(x, y, cardW, cardH, 8).fill(SOFT);
        doc
          .fillColor(ACCENT)
          .font("Helvetica-Bold")
          .fontSize(8)
          .text(label, x + pad, y + pad, { characterSpacing: 1.2 });
        doc
          .fillColor(INK)
          .font("Helvetica")
          .fontSize(10)
          .text(text, x + pad, y + pad + 16, { width: cardW - pad * 2, lineGap: 2 });
      };

      drawCard(L, "DELIVERY ADDRESS", addrText);
      drawCard(L + cardW + gap, "PAYMENT", payText);
      y += cardH + 16;

      /* ----- cash on delivery notice ----- */
      if (order.payment_method === "cod" && order.payment_status === "cod_due") {
        doc.roundedRect(L, y, W, 34, 8).fill("#FBEBD6");
        doc
          .fillColor(INK)
          .font("Helvetica")
          .fontSize(10)
          .text("Cash on delivery: please keep ", L + 14, y + 12, { continued: true })
          .font("Helvetica-Bold")
          .fillColor(ACCENT)
          .text(money(order.total), { continued: true })
          .font("Helvetica")
          .fillColor(INK)
          .text(" ready for the delivery partner.");
        y += 50;
      }

      /* ----- items table ----- */
      const col = { img: L, name: L + 66, qty: 340, unit: 372, total: 462 };
      const nameW = col.qty - 8 - col.name;
      const unitW = 84;
      const totalW = R - col.total;

      const tableHeader = () => {
        doc
          .fillColor(MUTED)
          .font("Helvetica-Bold")
          .fontSize(8)
          .text("ITEM", col.name, y, { characterSpacing: 1 })
          .text("QTY", col.qty, y, { width: 28, align: "center", characterSpacing: 1 })
          .text("PRICE", col.unit, y, { width: unitW, align: "right", characterSpacing: 1 })
          .text("TOTAL", col.total, y, { width: totalW, align: "right", characterSpacing: 1 });
        y += 14;
        doc.moveTo(L, y).lineTo(R, y).strokeColor(INK).lineWidth(1).stroke();
        y += 8;
      };

      tableHeader();

      items.forEach((it, idx) => {
        doc.font("Helvetica-Bold").fontSize(10.5);
        const nameH = doc.heightOfString(String(it.product_name || ""), { width: nameW });
        const rowH = Math.max(64, nameH + 24);

        if (y + rowH > 760) {
          doc.addPage();
          y = 40;
          tableHeader();
        }

        // photo
        const box = 52;
        doc.roundedRect(col.img, y + 2, box, box, 6).lineWidth(0.8).strokeColor(LINE).fillAndStroke(SOFT, LINE);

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
            .text(String(it.product_name || "?").charAt(0).toUpperCase(), col.img, y + 2 + box / 2 - 9, {
              width: box,
              align: "center",
            });
        }

        // text columns
        doc.fillColor(INK).font("Helvetica-Bold").fontSize(10.5).text(String(it.product_name || ""), col.name, y + 4, { width: nameW });
        doc
          .fillColor(MUTED)
          .font("Helvetica")
          .fontSize(9)
          .text(`${money(it.unit_price)} each`, col.name, y + 4 + nameH + 3, { width: nameW });

        doc.fillColor(INK).font("Helvetica").fontSize(10);
        doc.text(String(it.quantity), col.qty, y + 4, { width: 28, align: "center" });
        doc.text(money(it.unit_price), col.unit, y + 4, { width: unitW, align: "right" });
        doc.font("Helvetica-Bold").text(money(it.line_total), col.total, y + 4, { width: totalW, align: "right" });

        y += rowH;
        doc.moveTo(L, y - 6).lineTo(R, y - 6).strokeColor(LINE).lineWidth(0.6).stroke();
      });

      /* ----- totals ----- */
      if (y > 670) {
        doc.addPage();
        y = 40;
      }
      y += 10;

      const tx = 340;
      const tw = R - tx;
      const row = (label, val) => {
        doc
          .fillColor(MUTED)
          .font("Helvetica")
          .fontSize(10)
          .text(label, tx, y, { width: 100 });
        doc.fillColor(INK).text(val, tx + 100, y, { width: tw - 100, align: "right" });
        y += 19;
      };

      row("Subtotal", money(order.subtotal));
      if (Number(order.discount) > 0) row("Discount", `- ${money(order.discount)}`);
      row("Shipping", Number(order.shipping_charge) > 0 ? money(order.shipping_charge) : "Free");
      if (Number(order.tax) > 0) row("Tax", money(order.tax));

      y += 4;
      doc.roundedRect(tx - 10, y, tw + 10, 34, 8).fill(INK);
      doc
        .fillColor("#F4F8F7")
        .font("Helvetica-Bold")
        .fontSize(11)
        .text("TOTAL", tx + 4, y + 12, { width: 90 });
      doc
        .fillColor(AMBER)
        .fontSize(14)
        .text(money(order.total), tx + 90, y + 10, { width: tw - 100, align: "right" });
      y += 34 + 28;

      /* ----- support & policies ----- */
      const pol = settings.policies || {};
      const notes = [
        settings.supportEmail ? `Support: ${settings.supportEmail}` : null,
        pol.cancellation ? `Cancellation: ${pol.cancellation}` : null,
        pol.returns ? `Returns: ${pol.returns}` : null,
        "This document is an order confirmation, not a tax invoice.",
      ]
        .filter(Boolean)
        .join("\n");

      doc.font("Helvetica").fontSize(9);
      const notesH = doc.heightOfString(notes, { width: W, lineGap: 2 }) + 30;
      if (y + notesH > 790) {
        doc.addPage();
        y = 40;
      }

      doc.moveTo(L, y).lineTo(R, y).strokeColor(LINE).lineWidth(0.8).stroke();
      y += 12;
      doc.fillColor(ACCENT).font("Helvetica-Bold").fontSize(8).text("SUPPORT & POLICIES", L, y, { characterSpacing: 1.2 });
      y += 14;
      doc.fillColor(MUTED).font("Helvetica").fontSize(9).text(notes, L, y, { width: W, lineGap: 2 });

      /* ----- footer on every page ----- */
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        doc.page.margins.bottom = 0; // lets the footer sit near the page edge without creating a blank extra page
        doc
          .fillColor(MUTED)
          .font("Helvetica")
          .fontSize(8)
          .text(`ElectroMart  |  ${order.order_number}  |  Page ${i + 1} of ${range.count}`, L, 810, {
            width: W,
            align: "center",
            lineBreak: false,
          });
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = { generateOrderPdf, paymentLabel, absoluteImageUrl, loadImageBuffer };
