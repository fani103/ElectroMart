const router = require("express").Router();
const supabase = require("../config/supabase");
const { requireAuth } = require("../middleware/auth");
const orderService = require("../services/orderService");
const pay = require("../services/paymentService");
const { notifyLater } = require("../services/emailService");
const {
  validateCartItems,
  validateAddress,
  isUuid,
  HttpError,
  clean,
} = require("../utils/validation");

// POST /api/payments/create-order
// Creates a pending order and a Razorpay order using the trusted total.
router.post("/create-order", requireAuth, async (req, res, next) => {
  let orderId = null;

  try {
    if (!pay.isTestKey) {
      throw new HttpError(
        503,
        "Online payment is not configured (Razorpay TEST keys required).",
      );
    }

    const items = validateCartItems(req.body.items);
    const address = validateAddress(req.body.address);

    orderId = await orderService.createOrder(
      req.user.id,
      items,
      address,
      "razorpay",
    );

    const order = await orderService.getOrder(orderId);
    const rz = await pay.createRazorpayOrder(order);

    // Email is passed back to the checkout page and submitted
    // during verification. It is not used to verify the payment.
    const checkoutEmail =
      typeof req.body.email === "string" ? req.body.email.trim() : "";

    res.status(201).json({
      orderId: order.id,
      orderNumber: order.order_number,
      razorpayOrderId: rz.id,
      amount: rz.amount,
      currency: rz.currency,
      keyId: pay.publicKeyId(),
      checkoutEmail,
    });
  } catch (e) {
    if (orderId) {
      try {
        await orderService.cancelOrder(orderId);
      } catch (_) {
        // Best effort: releases reserved stock.
      }
    }

    next(e);
  }
});

// POST /api/payments/verify
router.post("/verify", requireAuth, async (req, res, next) => {
  try {
    const {
      orderId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      email,
    } = req.body || {};

    if (!isUuid(orderId) || !razorpay_order_id || !razorpay_payment_id) {
      throw new HttpError(400, "Invalid payment details.");
    }

    const order = await orderService.getOrderForUser(orderId, req.user.id);

    if (
      order.payment_method !== "razorpay" ||
      order.razorpay_order_id !== razorpay_order_id
    ) {
      throw new HttpError(400, "Payment does not match this order.");
    }

    if (
      !pay.verifyCheckoutSignature(
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      )
    ) {
      await supabase
        .from("payments")
        .update({
          status: "failed",
          failure_reason: "Invalid signature",
          updated_at: new Date().toISOString(),
        })
        .eq("provider_order_id", razorpay_order_id)
        .eq("status", "created");

      throw new HttpError(
        400,
        "Payment verification failed. If money was deducted, contact support with your order number.",
      );
    }

    // Confirm payment only after signature verification.
    const firstTime = await orderService.confirmPayment(
      order.id,
      razorpay_order_id,
      razorpay_payment_id,
    );

    if (firstTime) {
      const checkoutEmail =
        typeof email === "string" ? email.trim() : undefined;

      notifyLater(order.id, "order_confirmation", checkoutEmail);
    }

    res.json({
      verified: true,
      order: await orderService.getOrder(order.id),
    });
  } catch (e) {
    next(e);
  }
});

// POST /api/payments/failed
router.post("/failed", requireAuth, async (req, res, next) => {
  try {
    if (!isUuid(req.body.orderId)) {
      throw new HttpError(400, "Invalid order.");
    }

    const order = await orderService.getOrderForUser(
      req.body.orderId,
      req.user.id,
    );

    if (order.payment_status === "pending") {
      await supabase
        .from("payments")
        .update({
          failure_reason: clean(req.body.reason, 200) || "Payment failed",
          updated_at: new Date().toISOString(),
        })
        .eq("order_id", order.id)
        .eq("status", "created");
    }

    res.json({ recorded: true });
  } catch (e) {
    next(e);
  }
});

// POST /api/payments/cancel
router.post("/cancel", requireAuth, async (req, res, next) => {
  try {
    if (!isUuid(req.body.orderId)) {
      throw new HttpError(400, "Invalid order.");
    }

    await orderService.getOrderForUser(req.body.orderId, req.user.id);

    const result = await pay.cancelUnpaidOrder(req.body.orderId);

    if (result === "paid") {
      notifyLater(req.body.orderId, "order_confirmation");
    }

    res.json({ result });
  } catch (e) {
    next(e);
  }
});

// POST /api/payments/webhook
// Raw request body is mounted in server.js.
router.post("/webhook", async (req, res) => {
  try {
    const raw = req.body;

    if (!pay.verifyWebhookSignature(raw, req.headers["x-razorpay-signature"])) {
      return res.status(400).json({
        error: "Invalid signature",
      });
    }

    const event = JSON.parse(raw.toString("utf8"));
    const payment =
      event.payload && event.payload.payment && event.payload.payment.entity;

    if (
      (event.event === "payment.captured" || event.event === "order.paid") &&
      payment
    ) {
      const { data: row } = await supabase
        .from("payments")
        .select("order_id")
        .eq("provider_order_id", payment.order_id)
        .maybeSingle();

      if (row) {
        const first = await orderService
          .confirmPayment(row.order_id, payment.order_id, payment.id)
          .catch((err) => {
            // Previously swallowed silently. Now logged so a paid order never stays pending unnoticed.
            console.error(
              "[webhook] confirmPayment failed:",
              row.order_id,
              err.message,
            );
            return false;
          });

        if (first) {
          // Webhooks do not contain the checkout email reliably.
          // The email service falls back to the customer profile.
          notifyLater(row.order_id, "order_confirmation");
        }
      }
    } else if (event.event === "payment.failed" && payment) {
      await supabase
        .from("payments")
        .update({
          failure_reason:
            clean(payment.error_description, 200) || "Payment failed",
          updated_at: new Date().toISOString(),
        })
        .eq("provider_order_id", payment.order_id)
        .eq("status", "created");
    } else if (event.event === "refund.processed") {
      const refund = event.payload.refund.entity;

      const { data: order } = await supabase
        .from("orders")
        .select("id")
        .eq("razorpay_payment_id", refund.payment_id)
        .maybeSingle();

      if (order) {
        const { data: updated } = await supabase
          .from("orders")
          .update({
            payment_status: "refunded",
            refund_id: refund.id,
            refund_amount: refund.amount / 100,
            refunded_at: new Date().toISOString(),
          })
          .eq("id", order.id)
          .neq("payment_status", "refunded")
          .select("id");

        if (updated && updated.length) {
          notifyLater(order.id, "refund_confirmed");
        }
      }
    }

    res.json({ received: true });
  } catch (e) {
    console.error("[webhook]", e.message);
    res.status(500).json({ error: "Webhook error" });
  }
});

module.exports = router;
