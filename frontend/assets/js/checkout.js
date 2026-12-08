/* Checkout: address, email, payment method (Razorpay TEST / COD), order placement. */

document.addEventListener("DOMContentLoaded", () => {
  if (document.body.dataset.page === "checkout") {
    initCheckout();
  }
});

function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = resolve;
    script.onerror = () =>
      reject(
        new Error("Could not load Razorpay. Check your internet connection."),
      );

    document.head.appendChild(script);
  });
}

async function initCheckout() {
  const session = await Auth.requireLogin();
  if (!session) return;

  const root = document.getElementById("checkout-root");
  const buyNowMode =
    new URLSearchParams(location.search).get("mode") === "buynow";

  let items;

  if (buyNowMode) {
    try {
      items = [JSON.parse(sessionStorage.getItem("em_buy_now"))].filter(
        Boolean,
      );
    } catch {
      items = [];
    }
  } else {
    items = Cart.get();
  }

  items = items.map((item) => ({
    product_id: item.product_id,
    quantity: item.quantity,
  }));

  if (!items.length) {
    root.innerHTML = emptyState(
      "shopping-bag",
      "Nothing to check out",
      "Your cart is empty.",
      '<a class="btn btn-primary" href="products.html">Browse products</a>',
    );
    return icons();
  }

  root.innerHTML =
    '<div class="panel"><div class="skeleton" style="height:200px"></div></div>';

  let cfg;
  let check;

  try {
    [cfg, check] = await Promise.all([
      api("/api/config"),
      api("/api/products/validate-cart", {
        method: "POST",
        body: { items },
      }),
    ]);
  } catch (error) {
    root.innerHTML = errorState(error.message);
    document.getElementById("retry-btn").onclick = initCheckout;
    return icons();
  }

  const bad = check.items.filter(
    (row) => !row.product || !row.available || row.requested > row.max_quantity,
  );

  if (bad.length) {
    root.innerHTML = `
      <div class="alert alert-error">
        Some items are unavailable or have limited stock. Please review your cart.
      </div>
      <a class="btn btn-primary" href="cart.html">Back to cart</a>
    `;
    return;
  }

  const rows = check.items.map((row) => ({
    p: row.product,
    qty: row.requested,
  }));

  const subtotal = rows.reduce((sum, row) => sum + row.p.price * row.qty, 0);

  const shipping = subtotal >= cfg.freeShippingAbove ? 0 : cfg.shippingFlat;

  const tax = Math.round(subtotal * cfg.taxRatePercent) / 100;
  const total = subtotal + shipping + tax;

  const saved = JSON.parse(localStorage.getItem("em_addr") || "{}");

  const name =
    saved.full_name ||
    (session.user.user_metadata && session.user.user_metadata.full_name) ||
    "";

  const razorOk = !!cfg.razorpayKeyId;
  const accountEmail = session.user.email || "";

  root.innerHTML = `
    <form id="co-form" class="two-col" novalidate>
      <div>
        <div class="panel">
          <h3>Delivery address</h3>

          <div class="field">
            <label for="order_email">Email address for order confirmation</label>
            <input
              id="order_email"
              name="order_email"
              type="email"
              value="${esc(accountEmail)}"
              autocomplete="email"
              placeholder="you@example.com"
              required
            >
            <small style="color:var(--muted)">
              Your order confirmation and PDF receipt will be sent to this email.
            </small>
            <div class="err"></div>
          </div>

          <div class="form-row">
            <div class="field">
              <label for="full_name">Full name</label>
              <input
                id="full_name"
                name="full_name"
                value="${esc(name)}"
                autocomplete="name"
                required
              >
              <div class="err"></div>
            </div>

            <div class="field">
              <label for="phone">Mobile number</label>
              <input
                id="phone"
                name="phone"
                value="${esc(saved.phone || "")}"
                inputmode="tel"
                autocomplete="tel"
                placeholder="10-digit number"
                required
              >
              <div class="err"></div>
            </div>
          </div>

          <div class="field">
            <label for="line1">Address line 1</label>
            <input
              id="line1"
              name="line1"
              value="${esc(saved.line1 || "")}"
              autocomplete="address-line1"
              required
            >
            <div class="err"></div>
          </div>

          <div class="field">
            <label for="line2">Address line 2 (optional)</label>
            <input
              id="line2"
              name="line2"
              value="${esc(saved.line2 || "")}"
              autocomplete="address-line2"
            >
          </div>

          <div class="form-row">
            <div class="field">
              <label for="city">City</label>
              <input
                id="city"
                name="city"
                value="${esc(saved.city || "")}"
                required
              >
              <div class="err"></div>
            </div>

            <div class="field">
              <label for="state">State</label>
              <input
                id="state"
                name="state"
                value="${esc(saved.state || "")}"
                required
              >
              <div class="err"></div>
            </div>
          </div>

          <div class="field" style="max-width:220px">
            <label for="pincode">PIN code</label>
            <input
              id="pincode"
              name="pincode"
              value="${esc(saved.pincode || "")}"
              inputmode="numeric"
              maxlength="6"
              required
            >
            <div class="err"></div>
          </div>
        </div>

        <div class="panel">
          <h3>Payment method</h3>

          <label class="pay-opt">
            <input
              type="radio"
              name="pay"
              value="razorpay"
              ${razorOk ? "checked" : "disabled"}
            >
            <span>
              <b>Pay online (Razorpay - TEST mode)</b><br>
              <small style="color:var(--muted)">
                ${
                  razorOk
                    ? "Cards / UPI / netbanking using Razorpay test credentials. No real money is charged."
                    : "Online payment is not configured on the server."
                }
              </small>
            </span>
          </label>

          ${
            cfg.codEnabled
              ? `
                <label class="pay-opt">
                  <input
                    type="radio"
                    name="pay"
                    value="cod"
                    ${razorOk ? "" : "checked"}
                  >
                  <span>
                    <b>Cash on Delivery</b><br>
                    <small style="color:var(--muted)">
                      Pay when your order arrives.
                    </small>
                  </span>
                </label>
              `
              : ""
          }
        </div>
      </div>

      <aside class="panel">
        <h3>Order summary</h3>

        ${rows
          .map(
            (row) => `
              <div class="summary-row">
                <span>${esc(row.p.name)} × ${row.qty}</span>
                <span>${inr(row.p.price * row.qty)}</span>
              </div>
            `,
          )
          .join("")}

        <div
          class="summary-row"
          style="border-top:1px solid var(--border);margin-top:6px"
        >
          <span>Subtotal</span>
          <span>${inr(subtotal)}</span>
        </div>

        <div class="summary-row">
          <span>Shipping</span>
          <span>${shipping ? inr(shipping) : "Free"}</span>
        </div>

        ${
          tax
            ? `
              <div class="summary-row">
                <span>Tax</span>
                <span>${inr(tax)}</span>
              </div>
            `
            : ""
        }

        <div class="summary-row total">
          <span>Total</span>
          <span>${inr(total)}</span>
        </div>

        <div
          id="co-alert"
          class="alert"
          style="display:none;margin-top:12px"
        ></div>

        <button
          class="btn btn-primary btn-block"
          id="place-btn"
          type="submit"
        >
          Place order
        </button>

        <p style="font-size:.78rem;color:var(--muted);margin-top:8px">
          The server re-checks prices and stock when you place the order.
        </p>
      </aside>
    </form>
  `;

  icons();

  const form = document.getElementById("co-form");
  const alertBox = document.getElementById("co-alert");
  const btn = document.getElementById("place-btn");

  let placing = false;
  let pendingVerify = null;

  const setBusy = (busy, label) => {
    placing = busy;
    btn.disabled = busy;
    btn.innerHTML = busy
      ? `<span class="spinner"></span> ${label}`
      : "Place order";
  };

  const done = (orderId) => {
    if (buyNowMode) {
      sessionStorage.removeItem("em_buy_now");
    } else {
      Cart.clear();
    }

    location.replace(
      "order-confirmation.html?id=" + encodeURIComponent(orderId),
    );
  };

  const fail = (message) => {
    alertBox.className = "alert alert-error";
    alertBox.textContent = message;
    alertBox.style.display = "block";
  };

  function readAddress() {
    const address = {};
    let ok = true;

    const emailField = form.elements.order_email;
    const email = emailField.value.trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const emailContainer = emailField.closest(".field");

    emailContainer.classList.toggle("invalid", !emailValid);
    emailContainer.querySelector(".err").textContent = emailValid
      ? ""
      : "Enter a valid email address.";

    ok = emailValid;

    [
      "full_name",
      "phone",
      "line1",
      "line2",
      "city",
      "state",
      "pincode",
    ].forEach((key) => {
      address[key] = form.elements[key].value.trim();
    });

    const rules = {
      full_name: [address.full_name.length >= 2, "Enter the recipient name."],
      phone: [
        /^(\+91)?[6-9]\d{9}$/.test(address.phone.replace(/[\s-]/g, "")),
        "Enter a valid 10-digit mobile number.",
      ],
      line1: [address.line1.length >= 5, "Enter your address."],
      city: [address.city.length >= 2, "Enter your city."],
      state: [address.state.length >= 2, "Enter your state."],
      pincode: [
        /^\d{6}$/.test(address.pincode),
        "Enter a valid 6-digit PIN code.",
      ],
    };

    for (const [key, [valid, message]] of Object.entries(rules)) {
      const field = form.elements[key].closest(".field");

      field.classList.toggle("invalid", !valid);
      field.querySelector(".err").textContent = valid ? "" : message;
      ok = ok && valid;
    }

    return ok ? address : null;
  }

  async function verify(payload) {
    try {
      await api("/api/payments/verify", {
        method: "POST",
        auth: true,
        body: payload,
      });

      done(payload.orderId);
    } catch (error) {
      if (error.status === 0 || error.status >= 500) {
        pendingVerify = payload;

        alertBox.className = "alert alert-info";
        alertBox.innerHTML = `
          We could not confirm your payment because of a network problem.
          Your money is safe.
          <button
            type="button"
            class="btn btn-sm btn-primary"
            id="retry-verify"
          >
            Retry confirmation
          </button>
        `;
        alertBox.style.display = "block";

        document.getElementById("retry-verify").onclick = () => {
          alertBox.style.display = "none";
          verify(pendingVerify);
        };
      } else {
        fail(error.message);
      }

      setBusy(false);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (placing) return;

    alertBox.style.display = "none";

    const address = readAddress();

    if (!address) {
      return toast("Please fix the highlighted fields.", "error");
    }

    const orderEmail = form.elements.order_email.value.trim();

    localStorage.setItem("em_addr", JSON.stringify(address));

    const method = form.elements.pay.value;

    if (!method) {
      return fail("Please select a payment method.");
    }

    setBusy(true, method === "cod" ? "Placing order…" : "Starting payment…");

    try {
      if (method === "cod") {
        const result = await api("/api/orders", {
          method: "POST",
          auth: true,
          body: {
            items,
            address,
            email: orderEmail,
            paymentMethod: "cod",
          },
        });

        return done(result.order.id);
      }

      await loadRazorpay();

      const order = await api("/api/payments/create-order", {
        method: "POST",
        auth: true,
        body: {
          items,
          address,
          email: orderEmail,
        },
      });

      let paid = false;

      const razorpay = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: "ElectroMart",
        description: "Order " + order.orderNumber,
        order_id: order.razorpayOrderId,

        prefill: {
          name: address.full_name,
          email: orderEmail,
          contact: address.phone,
        },

        theme: { color: "#2563EB" },

        handler: (response) => {
          paid = true;
          setBusy(true, "Verifying payment…");

          verify({
            orderId: order.orderId,
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
        },

        modal: {
          ondismiss: async () => {
            if (paid) return;

            setBusy(false);

            try {
              const result = await api("/api/payments/cancel", {
                method: "POST",
                auth: true,
                body: { orderId: order.orderId },
              });

              if (result.result === "paid") {
                return done(order.orderId);
              }
            } catch {
              // Existing stale-order cleanup handles stock release.
            }

            fail(
              "Payment was cancelled. You have not been charged and your cart is unchanged.",
            );
          },
        },
      });

      razorpay.on("payment.failed", (response) => {
        api("/api/payments/failed", {
          method: "POST",
          auth: true,
          body: {
            orderId: order.orderId,
            reason: response.error && response.error.description,
          },
        }).catch(() => {});

        toast(
          "Payment failed. You can try again in the payment window.",
          "error",
        );
      });

      razorpay.open();
    } catch (error) {
      fail(error.message);
      setBusy(false);
    }
  });
}
