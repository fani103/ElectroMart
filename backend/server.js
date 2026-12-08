require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");

const supabase = require("./src/config/supabase");
const settings = require("./src/config/settings");
const pay = require("./src/services/paymentService");
const { retryFailed } = require("./src/services/emailService");

const app = express();

app.set("trust proxy", 1);

// --------------------------------------------------
// FRONTEND CONFIGURATION
// Assumes: project/frontend and project/backend/server.js
// --------------------------------------------------
const frontendDir = path.resolve(
  __dirname,
  process.env.FRONTEND_DIR || "../frontend",
);

// --------------------------------------------------
// CORS
// --------------------------------------------------
const allowedOrigins = (
  process.env.FRONTEND_URLS ||
  process.env.FRONTEND_URL ||
  "http://127.0.0.1:5500,http://localhost:5500"
)
  .split(",")
  .map((url) => url.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(
  cors((req, callback) => {
    const origin = req.get("origin");
    // The frontend is also served by this server, so same-origin requests
    // (e.g. http://localhost:5000 -> http://localhost:5000/api) must be allowed.
    const sameOrigin = `${req.protocol}://${req.get("host")}`;

    const allowed =
      !origin || origin === sameOrigin || allowedOrigins.includes(origin);

    if (!allowed) {
      return callback(new Error(`CORS blocked origin: ${origin}`));
    }

    callback(null, {
      origin: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    });
  }),
);

// --------------------------------------------------
// SECURITY HEADERS
// --------------------------------------------------
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
  });

  next();
});

// --------------------------------------------------
// RATE LIMITING
// --------------------------------------------------
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests. Please slow down." },
  }),
);

const sensitive = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again later." },
});

// --------------------------------------------------
// PAYMENT WEBHOOK
// Must be mounted before express.json()
// --------------------------------------------------
app.use(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "200kb" }),
);

app.use(express.json({ limit: "100kb" }));

// --------------------------------------------------
// HEALTH CHECK
// --------------------------------------------------
app.get("/api/health", async (req, res) => {
  try {
    const { error } = await supabase
      .from("products")
      .select("id", { head: true, count: "exact" })
      .limit(1);

    let razorpay = "not configured";
    if (pay.publicKeyId()) {
      razorpay = pay.isTestKey ? "test-mode" : "live";
    }

    res.status(error ? 503 : 200).json({
      status: error ? "degraded" : "ok",
      database: error ? "unreachable" : "ok",
      razorpay,
      gemini: process.env.GEMINI_API_KEY ? "configured" : "not configured",
      email: process.env.RESEND_API_KEY ? "configured" : "not configured",
      time: new Date().toISOString(),
    });
  } catch (error) {
    res.status(503).json({
      status: "degraded",
      database: "unreachable",
      time: new Date().toISOString(),
    });
  }
});

// --------------------------------------------------
// PUBLIC FRONTEND CONFIGURATION
// --------------------------------------------------
app.get("/api/config", (req, res) => {
  res.json({
    codEnabled: settings.codEnabled,
    lowStockThreshold: settings.lowStockThreshold,
    shippingFlat: settings.shippingFlat,
    freeShippingAbove: settings.freeShippingAbove,
    taxRatePercent: settings.taxRatePercent,
    maxQtyPerItem: settings.maxQtyPerItem,
    razorpayKeyId: pay.publicKeyId(),
    supportEmail: settings.supportEmail,
    categories: settings.categories,
  });
});

// --------------------------------------------------
// API ROUTES
// --------------------------------------------------
app.use("/api/products", require("./src/routes/products"));
app.use("/api/ai", require("./src/routes/ai"));
app.use("/api/orders", require("./src/routes/orders"));
app.use("/api/payments", sensitive, require("./src/routes/payments"));
app.use("/api/reviews", sensitive, require("./src/routes/reviews"));
app.use("/api/admin", require("./src/routes/admin"));

// Unknown API endpoints return JSON.
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Endpoint not found." });
});

// --------------------------------------------------
// SERVE FRONTEND HTML, CSS, JS, AND OTHER ASSETS
// (mounted once, after the API routes)
// --------------------------------------------------
app.use(express.static(frontendDir));

// --------------------------------------------------
// CENTRAL ERROR HANDLER
// --------------------------------------------------
app.use((err, req, res, next) => {
  const message = typeof err?.message === "string" ? err.message : "";

  if (
    message === "Not allowed by CORS" ||
    message.startsWith("CORS blocked origin:")
  ) {
    return res.status(403).json({ error: "Origin not allowed." });
  }

  if (err.name === "MulterError") {
    return res.status(400).json({
      error:
        err.code === "LIMIT_FILE_SIZE"
          ? "Image must be 5 MB or smaller."
          : "Upload failed.",
    });
  }

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON." });
  }

  const status = err.status || 500;

  if (status >= 500) {
    console.error("[error]", err);
  }

  res.status(status).json({
    error:
      status >= 500 && !err.status
        ? "Something went wrong on our side. Please try again."
        : message || "Request failed.",
  });
});

// --------------------------------------------------
// BACKGROUND JOBS
// --------------------------------------------------
async function cancelStalePayments() {
  const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("orders")
    .select("id")
    .eq("payment_method", "razorpay")
    .eq("payment_status", "pending")
    .eq("order_status", "pending")
    .lt("created_at", cutoff)
    .limit(20);

  if (error) {
    console.warn("[jobs] stale payment lookup failed:", error.message);
    return;
  }

  for (const order of data || []) {
    await pay
      .cancelUnpaidOrder(order.id)
      .catch((err) => console.warn("[jobs] stale cancel failed:", err.message));
  }
}

// --------------------------------------------------
// START SERVER
// --------------------------------------------------
const PORT = process.env.PORT || 5000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`ElectroMart server running on port ${PORT}`);
    console.log(`Frontend directory: ${frontendDir}`);
    console.log(`Admin page: http://localhost:${PORT}/admin.html`);
  });

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    setInterval(
      () => cancelStalePayments().catch(() => {}),
      10 * 60 * 1000,
    ).unref();

    setInterval(() => retryFailed().catch(() => {}), 15 * 60 * 1000).unref();
  }
}

module.exports = app;
