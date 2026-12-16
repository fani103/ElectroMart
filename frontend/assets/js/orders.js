/* My Orders + Order confirmation pages. */
const STEPS = ["pending", "confirmed", "processing", "shipped", "delivered"];
const pill = (v) =>
  `<span class="status-pill s-${esc(v)}">${esc(String(v).replace("_", " "))}</span>`;
const payLabel = (o) => (o.payment_method === "cod" ? "COD" : "Razorpay");
const payStatusLabel = (o) =>
  ({
    paid: "Paid",
    cod_due: "Payment due on delivery",
    pending: "Pending",
    failed: "Failed",
    cancelled: "Cancelled",
    refund_pending: "Refund pending",
    refunded: "Refunded",
  })[o.payment_status] || o.payment_status;
const addrHtml = (a) =>
  `${esc(a.full_name)}<br>${esc(a.line1)} ${esc(a.line2 || "")}<br>${esc(a.city)}, ${esc(a.state)} - ${esc(a.pincode)}<br>Phone: ${esc(a.phone)}`;

document.addEventListener("DOMContentLoaded", () => {
  const p = document.body.dataset.page;
  if (p === "orders") initOrders();
  if (p === "confirmation") initConfirmation();
});

function tracker(o) {
  if (o.order_status === "cancelled")
    return '<p style="margin:10px 0">' + pill("cancelled") + "</p>";
  const idx = STEPS.indexOf(o.order_status);
  return `<div class="tracker" aria-label="Order progress">${STEPS.map((s, i) => `<div class="step ${i <= idx ? "done" : ""}"><div class="dot">${i <= idx ? "✓" : ""}</div>${s}</div>`).join("")}</div>`;
}

async function pdfClick(btn, o) {
  btn.disabled = true;
  try {
    await downloadPdf(o.id, o.order_number);
  } catch (e) {
    toast(e.message, "error");
  }
  btn.disabled = false;
}

async function initOrders() {
  if (!(await Auth.requireLogin())) return;
  const root = document.getElementById("orders-root");
  const load = async () => {
    root.innerHTML =
      '<div class="order-card"><div class="skeleton" style="height:120px"></div></div>';
    try {
      const { orders } = await api("/api/orders", { auth: true });
      if (!orders.length) {
        root.innerHTML = emptyState(
          "package",
          "No orders yet",
          "When you place an order it will show up here.",
          '<a class="btn btn-primary" href="products.html">Start shopping</a>',
        );
        return icons();
      }
      root.innerHTML = orders
        .map(
          (o) => `<div class="order-card" data-id="${o.id}">
        <div class="order-head"><div><b>${esc(o.order_number)}</b><br><small style="color:var(--muted)">${fmtDate(o.created_at)}</small></div>
          <div style="text-align:right"><b>${inr(o.total)}</b><br>${pill(o.order_status)} ${pill(o.payment_status)}</div></div>
        ${tracker(o)}
        <p style="font-size:.88rem;color:var(--muted)">Payment: <b style="color:var(--text)">${payLabel(o)}</b> · ${esc(payStatusLabel(o))}</p>
        ${o.order_items.map((i) => `<div class="summary-row"><span>${i.product_id ? `<a href="product-details.html?id=${i.product_id}">${esc(i.product_name)}</a>` : esc(i.product_name)} × ${i.quantity}</span><span>${inr(i.line_total)}</span></div>`).join("")}
        <div class="summary-row"><span>Shipping</span><span>${Number(o.shipping_charge) ? inr(o.shipping_charge) : "Free"}</span></div>
        <p style="font-size:.85rem;margin:8px 0"><b>Delivery to:</b><br>${addrHtml(o.shipping_address)}</p>
        <div class="row-actions" style="display:flex;gap:8px;flex-wrap:wrap">
          ${o.order_status !== "pending" ? `<button class="btn btn-outline btn-sm" data-pdf="${o.id}"><i data-lucide="download"></i> Download PDF</button>` : ""}
          ${["pending", "confirmed", "processing"].includes(o.order_status) ? `<button class="btn btn-danger btn-sm" data-cancel="${o.id}">Cancel order</button>` : ""}
          ${o.order_status === "delivered" ? '<span style="font-size:.85rem;color:var(--muted)">Click a product above to write a review.</span>' : ""}</div></div>`,
        )
        .join("");
      icons();
      root.onclick = async (e) => {
        const d = e.target.closest("[data-pdf]"),
          c = e.target.closest("[data-cancel]");
        if (d)
          pdfClick(
            d,
            orders.find((o) => o.id === d.dataset.pdf),
          );
        if (
          c &&
          confirm("Cancel this order? Items will be returned to stock.")
        ) {
          c.disabled = true;
          try {
            await api(`/api/orders/${c.dataset.cancel}/cancel`, {
              method: "POST",
              auth: true,
            });
            toast("Order cancelled.", "success");
            load();
          } catch (err) {
            toast(err.message, "error");
            c.disabled = false;
          }
        }
      };
    } catch (e) {
      root.innerHTML = errorState(e.message);
      document.getElementById("retry-btn").onclick = load;
      icons();
    }
  };
  load();
}

async function initConfirmation() {
  if (!(await Auth.requireLogin())) return;
  const root = document.getElementById("confirm-root");
  const id = new URLSearchParams(location.search).get("id");
  const notFound = () =>
    emptyState(
      "package-x",
      "Order not found",
      "This order does not exist or belongs to another account.",
      '<a class="btn btn-primary" href="orders.html">My orders</a>',
    );
  if (!id) {
    root.innerHTML = notFound();
    return icons();
  }
  try {
    const { order: o } = await api("/api/orders/" + encodeURIComponent(id), {
      auth: true,
    });
    const cancelled = o.order_status === "cancelled";
    const unpaid =
      !cancelled &&
      o.payment_method === "razorpay" &&
      o.payment_status !== "paid";
    const [icon, title, note] = cancelled
      ? ["x", "Order cancelled", "This order will not be delivered."]
      : unpaid
        ? [
            "clock",
            "Payment not confirmed",
            "We have not received a verified payment for this order yet.",
          ]
        : [
            "check",
            o.payment_method === "cod"
              ? "Order placed"
              : "Payment received, order placed",
            "A confirmation email with your PDF is on its way.",
          ];
    const row = (label, value, cls = "") =>
      `<div class="oc-row ${cls}"><span>${label}</span><span>${value}</span></div>`;

    root.innerHTML = `
      <div class="oc-hero ${cancelled ? "bad" : unpaid ? "wait" : ""}">
        <div class="oc-icon"><i data-lucide="${icon}"></i></div>
        <h1>${title}</h1><p>${note}</p>
        <div class="oc-number">Order <b>${esc(o.order_number)}</b>, ${fmtDate(o.created_at)}</div>
      </div>
      ${cancelled ? "" : `<div class="panel">${tracker(o)}</div>`}
      <div class="panel"><h2>Items</h2>
        ${o.order_items.map((i) => row(`${esc(i.product_name)} <small>× ${i.quantity}</small>`, inr(i.line_total))).join("")}
        <div class="oc-sum">
          ${row("Subtotal", inr(o.subtotal))}
          ${row("Shipping", Number(o.shipping_charge) ? inr(o.shipping_charge) : "Free")}
          ${Number(o.tax) ? row("Tax", inr(o.tax)) : ""}
          ${row("Total", inr(o.total), "oc-total")}
        </div>
      </div>
      <div class="oc-two">
        <div class="panel"><h2>Delivery address</h2><p>${addrHtml(o.shipping_address)}</p></div>
        <div class="panel"><h2>Payment</h2><p>${payLabel(o)}<br>${esc(payStatusLabel(o))}</p></div>
      </div>
      <div class="oc-actions">
        <a class="btn btn-primary" href="orders.html">Track my order</a>
        ${unpaid || o.order_status === "pending" ? "" : '<button class="btn btn-outline" id="pdf-btn"><i data-lucide="download"></i> Download PDF</button>'}
        <a class="btn btn-ghost" href="products.html">Continue shopping</a>
      </div>`;
    const pdf = document.getElementById("pdf-btn");
    if (pdf) pdf.onclick = () => pdfClick(pdf, o);
  } catch (e) {
    root.innerHTML = e.status === 404 ? notFound() : errorState(e.message);
    const retry = document.getElementById("retry-btn");
    if (retry) retry.onclick = initConfirmation;
  }
  icons();
}
