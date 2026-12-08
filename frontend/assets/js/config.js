// PUBLIC configuration only. Never put secret keys here.
// - SUPABASE_ANON_KEY is the public "anon / publishable" key (safe in the browser, protected by RLS).
// - The service-role key, Razorpay secret, Gemini key and email key live ONLY in the backend .env.
window.ELECTROMART_CONFIG = {
  API_BASE_URL: "https://electromart-rdma.onrender.com", // Render backend URL in production, e.g. https://electromart-api.onrender.com
  SUPABASE_URL: "https://xrkriqnprsuwpwquwbeq.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_uRggrBM9nya15H8tGBidsg_AsP5t3zN",
};
