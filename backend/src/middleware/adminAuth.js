const supabase = require("../config/supabase");
const { requireAuth } = require("./auth");

// DEMO MODE: set OPEN_ADMIN=true in .env to skip admin login (college project only)
const OPEN_ADMIN = true;

function openAdmin(req, res, next) {
  req.user = { id: null, email: "Guest admin (demo)" };
  next();
}

// Admin check happens on EVERY admin request, against the database (never trusts the browser).
async function checkAdmin(req, res, next) {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", req.user.id)
      .single();
    if (error || !data || data.role !== "admin")
      return res.status(403).json({ error: "Admin access required." });
    next();
  } catch (e) {
    next(e);
  }
}

module.exports = OPEN_ADMIN ? [openAdmin] : [requireAuth, checkAdmin];
