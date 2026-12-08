require("dotenv").config();
const Razorpay = require("razorpay");

const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

console.log("key id:", keyId.slice(0, 12) + "...", "| secret length:", keySecret.length);

new Razorpay({ key_id: keyId, key_secret: keySecret })
  .orders.create({ amount: 10000, currency: "INR", receipt: "test_1" })
  .then((o) => console.log("OK", o.id))
  .catch((e) =>
    console.error("FAIL", {
      statusCode: e.statusCode,
      description: e.error && e.error.description,
      raw: e.message,
    }),
  );
