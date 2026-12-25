<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:10302D,100:A85A05&height=220&section=header&text=ElectroMart&fontSize=64&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=Full-stack%20electronics%20store&descAlignY=58&descSize=20" alt="ElectroMart banner" width="100%" />

<a href="https://electromart-rdma.onrender.com">
  <img src="https://readme-typing-svg.demolab.com?font=Poppins&weight=600&size=22&duration=3200&pause=900&color=A85A05&center=true&vCenter=true&width=760&lines=Browse+%C2%B7+Cart+%C2%B7+Pay+%C2%B7+Track;Razorpay+test-mode+payments+%2B+Cash+on+Delivery;PDF+order+summaries+and+email+updates;AI+shopping+assistant+powered+by+Gemini" alt="Animated tagline: Browse, Cart, Pay, Track" />
</a>

<br/>

<a href="https://electromart-rdma.onrender.com"><img src="https://img.shields.io/badge/%F0%9F%9A%80_Live_Demo-electromart--rdma.onrender.com-A85A05?style=for-the-badge" alt="Live demo" /></a>
<a href="https://github.com/fani103/ElectroMart"><img src="https://img.shields.io/badge/GitHub-fani103%2FElectroMart-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub repository" /></a>
<a href="https://electromart-rdma.onrender.com/api/health"><img src="https://img.shields.io/badge/API-health_check-1C7A4F?style=for-the-badge" alt="API health check" /></a>

<img src="https://img.shields.io/badge/Payments-Razorpay_TEST_mode-0C2451?style=flat-square&logo=razorpay&logoColor=white" alt="Razorpay test mode" />
<img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 18+" />
<img src="https://img.shields.io/github/stars/fani103/ElectroMart?style=flat-square&color=F2A33A" alt="GitHub stars" />
<img src="https://img.shields.io/github/last-commit/fani103/ElectroMart?style=flat-square&color=10302D" alt="Last commit" />

<br/><br/>

**[Overview](#overview)** &nbsp;·&nbsp;
**[Features](#features)** &nbsp;·&nbsp;
**[Tech stack](#tech-stack)** &nbsp;·&nbsp;
**[Architecture](#architecture)** &nbsp;·&nbsp;
**[Quick start](#quick-start)** &nbsp;·&nbsp;
**[Setup guides](#setup-guides)** &nbsp;·&nbsp;
**[API](#api-reference)** &nbsp;·&nbsp;
**[Security](#security)** &nbsp;·&nbsp;
**[Troubleshooting](#troubleshooting)**

</div>

> [!IMPORTANT]
> **Payments run in Razorpay TEST mode only. No real money is ever charged.** The backend refuses any key that does not start with `rzp_test_`.
>
> The live demo is hosted on Render's free tier, so the **first load can take about a minute** while the server wakes up.

---

<a id="overview"></a>
## 📖 Overview

ElectroMart is a complete full-stack e-commerce website: product catalogue, guest cart, secure checkout (Razorpay **test mode** + Cash on Delivery), order tracking, PDF order confirmations, email updates, verified-purchase reviews, an admin dashboard with live analytics, and a Gemini-powered shopping assistant.

It is a three-tier web application. A static HTML/CSS/JavaScript frontend talks to a Node.js/Express REST API, which stores data in Supabase (PostgreSQL, Auth and Storage). Customers can browse and search as guests, keep a cart in the browser, and sign in only at checkout. Orders are created atomically in the database, so stock can never be oversold.

> **Key idea:** the browser is never trusted. Prices, totals, payment status and admin rights are all decided on the server and in the database.

<!--
SCREENSHOTS: add your own images to a folder such as docs/screenshots and uncomment this block.

<div align="center">
  <img src="docs/screenshots/home.png" width="48%" alt="Home page" />
  <img src="docs/screenshots/checkout.png" width="48%" alt="Checkout" />
  <img src="docs/screenshots/admin.png" width="48%" alt="Admin dashboard" />
  <img src="docs/screenshots/order-email.png" width="48%" alt="Order email" />
</div>
-->

---

<a id="features"></a>
## ✨ Features

| | For customers |
|---|---|
| 🛍️ | **Catalogue**: browse, search, filter and sort products; product pages with specs, stock and related items |
| 🛒 | **Guest cart** in the browser, sign in only at checkout, and **Buy Now** on every product card |
| 💳 | **Razorpay (test) and Cash on Delivery**; the backend recalculates every price and verifies payments idempotently |
| 📦 | **Atomic stock reservation** with row locks, so no overselling; cancelling returns the stock |
| 🧾 | **Order PDF and emails** (confirmation, shipped, delivered) with product photos, sent to the checkout address |
| 📍 | **My Orders** with a progress tracker, PDF re-download and cancellation |
| ⭐ | **Verified reviews**: only for delivered purchases, one per purchase, with admin moderation |
| 🤖 | **Gemini assistant** (floating widget and `ai.html`) that never sees secrets and never invents data |

| | For administrators |
|---|---|
| 🛠️ | Manage products with image upload, orders, COD collection, refunds and review moderation |
| 📊 | Live analytics dashboard (Supabase Realtime, with polling as a fallback) |
| 📬 | Email status tab with retry for failed notifications |

---

<a id="tech-stack"></a>
## 🧰 Tech stack

<p align="center">
  <img src="https://skillicons.dev/icons?i=html,css,js,nodejs,express,supabase,postgres,github&perline=8" alt="HTML, CSS, JavaScript, Node.js, Express, Supabase, PostgreSQL, GitHub" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Razorpay-0C2451?style=for-the-badge&logo=razorpay&logoColor=white" alt="Razorpay" />
  <img src="https://img.shields.io/badge/Gemini-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Google Gemini" />
  <img src="https://img.shields.io/badge/Brevo-0B996E?style=for-the-badge&logo=brevo&logoColor=white" alt="Brevo" />
  <img src="https://img.shields.io/badge/Render-46E3B7?style=for-the-badge&logo=render&logoColor=black" alt="Render" />
</p>

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript, Poppins, Lucide icons |
| Backend | Node.js 18+, Express, dotenv, express-rate-limit, multer |
| Database, Auth, Storage | Supabase (PostgreSQL with RLS, Auth including Google OAuth, Storage) |
| Payments | Razorpay (test mode) |
| AI | Google Gemini (`@google/generative-ai`) |
| Email | **Brevo** transactional API (Resend supported as an optional fallback) |
| PDF | PDFKit |
| Hosting | Render (API and frontend in one service, or the frontend separately on Netlify), Supabase |

---

<a id="architecture"></a>
## 🏗️ Architecture

```mermaid
flowchart LR
  B["Browser<br/>HTML, CSS, JavaScript"] -->|"Supabase JS: sign-in, Realtime"| S[("Supabase<br/>PostgreSQL, Auth, Storage")]
  B -->|"fetch + Bearer token"| A["Express API<br/>Render"]
  A -->|"service-role key (server only)"| S
  A --> R["Razorpay<br/>test mode"]
  A --> G["Gemini<br/>answers from DB data"]
  A --> M["Brevo<br/>email + PDF attachment"]
```

### Order flow

```mermaid
flowchart LR
  P["Pending"] --> C["Confirmed"] --> PR["Processing"] --> SH["Shipped"] --> D["Delivered"]
  P -. "unpaid for 30 min" .-> X["Cancelled"]
  C -. "before shipping" .-> X
```

- **Razorpay:** `pending / pending` → payment verified → `confirmed / paid`.
- **Cash on Delivery:** `confirmed / cod_due` → admin records the cash → `paid`.
- Payment *method* and payment *status* are separate columns.

<details>
<summary><b>📁 Folder structure</b></summary>

```
ElectroMart/
├── frontend/            12 HTML pages, assets/css (6), assets/js (10), netlify.toml
├── backend/             server.js, src/{config,routes,middleware,services,utils}, .env.example
├── supabase/            schema.sql (tables, RLS, functions), seed.sql (optional demo rows)
├── tests/               README.md (checklist) + automated/ (3 test scripts)
└── README.md
```

Extra files beyond the basic layout: `backend/src/config/settings.js` (store rules from env), `backend/src/services/productService.js` (discount, stock and rating logic), `supabase/seed.sql`, `tests/automated/*`. The homepage is `frontend/index.html`.

</details>

<details>
<summary><b>🗄️ Database tables and analytics rules</b></summary>

`profiles` (id → auth.users, email, name, phone, **role**) · `products` · `orders` (address snapshot, totals, payment_method, payment_status, order_status, Razorpay refs, refund fields) · `order_items` (name and price snapshots) · `payments` (provider refs, verification flag) · `reviews` (unique per `order_item_id`) · `notifications` (unique per order and type; status, attempts, error).

Functions: `create_order_atomic`, `cancel_order_atomic`, `confirm_payment_atomic`, `is_admin`, plus triggers for profile creation and role-change protection.

**Analytics rules**
- *Collected revenue*: orders with payment_status `paid`. Cancelled, refund-pending and refunded orders are excluded.
- *Order value*: all non-cancelled orders.
- *COD outstanding*: non-cancelled COD orders still `cod_due`.
- *Pending orders*: status pending or confirmed. Refunds are shown separately.

</details>

---

<a id="quick-start"></a>
## ⚡ Quick start

**Prerequisites:** Node.js 18+, Git, a code editor, and free accounts for Supabase, Razorpay (test keys), Google AI Studio (Gemini key), Brevo, and Render (plus Netlify and Google Cloud only if you need them).

```powershell
# Windows PowerShell
git clone https://github.com/fani103/ElectroMart.git
cd ElectroMart\backend
npm install
copy .env.example .env      # then edit .env
```

```bash
# macOS / Linux
git clone https://github.com/fani103/ElectroMart.git
cd ElectroMart/backend && npm install && cp .env.example .env
```

**Run it locally**

```powershell
cd backend ; npm run dev                 # API on http://localhost:5000  (check /api/health)
cd ..\frontend ; npx serve -l 5500 .     # or VS Code "Live Server" on port 5500
```

Open `http://localhost:5500`. Make sure that address is in `FRONTEND_URLS` and in the Supabase redirect URLs.

The backend also serves the `frontend/` folder, so with the API running you can open `http://localhost:5000` directly, and the admin page is at `/admin.html`.

### Backend environment variables (`backend/.env`)

Never commit `.env` (it is in `.gitignore`).

| Variable | Purpose | Secret? |
|---|---|---|
| `PORT` | Server port (Render sets it) | no |
| `FRONTEND_URLS` | Comma-separated allowed CORS origins | no |
| `FRONTEND_URL` | Used for links in emails | no |
| `SITE_URL` | Public address of the site, used for product photo links in emails (falls back to Render's own URL) | no |
| `SUPABASE_URL` | Project URL | no |
| `SUPABASE_SERVICE_ROLE_KEY` | Full database access | **YES** |
| `SUPABASE_STORAGE_BUCKET` | Default `product-images` | no |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | **Test** keys (`rzp_test_…`) | secret = **YES** |
| `RAZORPAY_WEBHOOK_SECRET` | Optional webhook secret | **YES** |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI assistant | key = **YES** |
| `BREVO_API_KEY` | Brevo API key with *Transactional email* permission | **YES** |
| `BREVO_SENDER_EMAIL` | The sender address you verified in Brevo | no |
| `SHOP_EMAIL` | Receives a bcc copy of every order confirmation | no |
| `SUPPORT_EMAIL` | Reply-to address and the support contact shown in emails | no |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional fallback, only used when `BREVO_API_KEY` is not set | key = **YES** |
| `COD_ENABLED`, `LOW_STOCK_THRESHOLD`, `SHIPPING_FLAT`, `FREE_SHIPPING_ABOVE`, `TAX_RATE_PERCENT`, `MAX_QTY_PER_ITEM` | Store rules | no |

### Frontend configuration

Edit `frontend/assets/js/config.js` (public values only):

```js
API_BASE_URL: 'http://localhost:5000',          // your Render URL in production
SUPABASE_URL: 'https://xxxx.supabase.co',
SUPABASE_ANON_KEY: '<anon / publishable key>'   // safe in the browser; RLS protects data
```

**Never** put the service-role key or any other secret here.

---

<a id="setup-guides"></a>
## 🧭 Setup guides

<details>
<summary><b>🗃️ Supabase project and SQL schema</b></summary>

1. supabase.com → **New project** (note the database password; pick a region near you).
2. **SQL Editor → New query** → paste all of `supabase/schema.sql` → **Run**. It is safe to re-run.
3. (Optional) run `supabase/seed.sql` for demo products. Real products are added from the admin dashboard.
4. **Verify RLS:** Table Editor → each table shows "RLS enabled". Try the checks in `tests/README.md`.
5. **Storage:** the script creates a public-read bucket `product-images` (uploads happen only through the backend). Confirm it exists under Storage.
6. **Realtime:** the script adds `orders`, `products` and `payments` to the `supabase_realtime` publication. If unavailable, the dashboard falls back to polling.

</details>

<details>
<summary><b>🔐 Authentication, Google sign-in and the first admin</b></summary>

- **Authentication → Providers → Email:** enabled. For easy demos you may switch off "Confirm email".
- **Google:** Google Cloud Console → APIs & Services → Credentials → *OAuth client ID (Web)*. The authorized redirect URI is the callback shown in Supabase (for example `https://<project>.supabase.co/auth/v1/callback`). Paste the Client ID and Secret into Supabase and enable it.
- **Authentication → URL Configuration:** *Site URL* is your site address (or `http://localhost:5500` locally). Under *Redirect URLs* add your site with `/**` and `http://localhost:5500/**`.

**Secure admin provisioning.** Nobody can become admin through sign-up, Google or the API, because a database trigger blocks role changes from API users. To create the first admin:

1. Sign up normally on the site with the admin's email.
2. In the Supabase **SQL Editor** run (replace the email):
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
3. Sign in and open `admin.html`. Opening the page alone grants nothing, because every admin API call re-checks the role in the database.

</details>

<details>
<summary><b>💳 Razorpay test-mode setup</b></summary>

1. Razorpay dashboard → switch to **Test Mode** → Settings → API Keys → copy the Key Id and Secret into `.env`.
2. Test card: `4111 1111 1111 1111`, any future expiry, any CVV; on the bank test page choose *Success* or *Failure*. Test UPI: `success@razorpay` succeeds, `failure@razorpay` fails.
3. **Webhook (optional):** Dashboard → Webhooks → URL `https://<your-render-app>/api/payments/webhook`, put the secret in `RAZORPAY_WEBHOOK_SECRET`, and enable `payment.captured`, `payment.failed` and `refund.processed`. It is not needed for the normal flow, but it makes confirmation resilient if the tab closes after paying.
4. The server **refuses** live keys.

</details>

<details>
<summary><b>🤖 Gemini assistant setup</b></summary>

Get a key at aistudio.google.com ("Get API key") and put it in `GEMINI_API_KEY`. The default model is `gemini-2.0-flash`; change `GEMINI_MODEL` if Google retires it. Verify by asking the widget "phones under 30000", and check that `/api/health` shows `gemini: configured`.

</details>

<details open>
<summary><b>✉️ Email setup (Brevo)</b></summary>

Order emails (confirmation, paid, shipped, delivered, cancelled and refund) are sent through the **Brevo** transactional API, with product photos and a PDF summary attached to the confirmation.

1. Create a Brevo account and verify a sender under **Senders, Domains and Dedicated IPs → Senders**.
2. Create a key under **SMTP and API → API keys** with *Transactional email* permission.
3. Set `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` (the verified sender) in your environment.
4. **IP allow-listing:** if Brevo's "block unauthorized IP addresses" setting is active, requests from your server are rejected. Either deactivate it for API keys or add your server's IP. Free hosting can change IP addresses, so deactivating is the more reliable choice for a demo.

**How delivery behaves**
- Every email for an order goes to the address typed at checkout, so shipped and delivered updates reach the same inbox as the confirmation.
- Failed emails are stored in `notifications`. The server retries automatically every 15 minutes (maximum 5 attempts), and the admin **Emails** tab has a *Retry* button.
- Errors that can never succeed (HTTP 4xx other than 429, such as an invalid sender) are **not** retried.
- A unique `(order_id, type)` row guarantees one email per event.
- Free-mail senders such as `@gmail.com` are rewritten by Brevo to its own sending address, and may land in spam. For production, verify your own domain in Brevo and send from `orders@yourdomain`.

**Optional fallback:** if `BREVO_API_KEY` is not set, the server uses Resend (`RESEND_API_KEY` and `EMAIL_FROM`). Without a verified domain, Resend only delivers to your own account email.

</details>

<details>
<summary><b>🧾 PDF generation and product images</b></summary>

`GET /api/orders/:id/pdf` builds the PDF on demand from saved data (owner or admin only, `Cache-Control: private, no-store`, never public). It is titled *Order Confirmation*, not a tax invoice.

- Each item shows its product photo, read from the `frontend/` images folder. If a photo is missing or in an unsupported format, a neutral placeholder is shown.
- Amounts print as "Rs." because PDFKit's built-in font has no ₹ glyph. The email uses ₹.
- Admin → Products → upload JPG, PNG or WebP (up to 5 MB). Files are stored in Supabase Storage, and a neutral SVG placeholder shows if an image is missing or broken. See `frontend/assets/images/README.txt` for licensing (Unsplash, Pexels, Lucide).

</details>

<details>
<summary><b>🚀 Deployment (Render, optional Netlify)</b></summary>

**Single service on Render (how the live demo runs).** New **Web Service** → this repo → **Root directory** `backend` · **Build** `npm install` · **Start** `npm start` · add every variable from the table above under *Environment*. The Express server also serves the `frontend/` folder, so one service hosts both the site and the API. Check `https://<app>.onrender.com/api/health`.

**Separate frontend on Netlify (optional).** Add new site → import the Git repo. **Base directory:** `frontend` · **Build command:** *(empty)* · **Publish directory:** `.` Then set `API_BASE_URL` in `config.js` to your Render URL and commit.

**CORS and redirects checklist**
- Render `FRONTEND_URLS` = the exact frontend origin (no trailing slash). Add `http://localhost:5500` while developing.
- Supabase *Site URL* and *Redirect URLs* include your site address (`/**`).
- The Google OAuth redirect URI is the Supabase callback URL.

The free Render tier sleeps after inactivity. The site shows a "server is waking up" banner on slow first requests.

</details>

---

<a id="api-reference"></a>
## 🔌 API reference

Auth column: **—** public · **User** Bearer token · **Admin** Bearer token and admin role. Errors are JSON `{ "error": "message" }` (400 invalid input, 401 not signed in, 403 forbidden, 404 not found, 409 conflict such as stock, 429 rate limit, 502/503 external service).

<details>
<summary><b>Public and customer endpoints</b></summary>

| Method and path | Auth | Input | Response and notes |
|---|---|---|---|
| GET `/api/health` | — | | Status of database, Razorpay, Gemini and email |
| GET `/api/config` | — | | Public store settings and the Razorpay **key id** |
| GET `/api/products` | — | `search, category, minPrice, maxPrice, availability=in_stock, sort, offers=true, page, limit` | `{products,total,page,limit}` |
| GET `/api/products/categories` | — | | Categories |
| POST `/api/products/validate-cart` | — | `{items:[{product_id,quantity}]}` | Trusted prices and stock |
| GET `/api/products/reviews/latest` | — | | 3 newest approved reviews |
| GET `/api/products/:id` | — | | Product, related items, reviews (404 if inactive) |
| POST `/api/ai/chat` | optional | `{message,history}` | `{answer,products}`; 15 requests per minute; order questions need sign-in |
| POST `/api/orders` | User | `{items,address,paymentMethod:"cod"}` | `{order}`; 403 if COD is off; 409 on stock |
| GET `/api/orders` | User | | Own orders |
| GET `/api/orders/:id` | User (owner or admin) | | Order and reviewable item ids |
| POST `/api/orders/:id/cancel` | User (owner) | | Cancels before shipping and restocks |
| GET `/api/orders/:id/pdf` | User (owner or admin) | | PDF file |
| POST `/api/payments/create-order` | User | `{items,address}` | Razorpay order and key id; reserves stock |
| POST `/api/payments/verify` | User (owner) | `{orderId,razorpay_order_id,razorpay_payment_id,razorpay_signature}` | Verifies the HMAC, idempotent |
| POST `/api/payments/failed` | User | `{orderId,reason}` | Records a failed attempt |
| POST `/api/payments/cancel` | User | `{orderId}` | Popup closed: releases stock (or confirms if Razorpay says paid) |
| POST `/api/payments/webhook` | Razorpay signature | raw JSON | Optional; idempotent |
| POST `/api/reviews` | User | `{productId,rating 1-5,comment}` | 403 unless a delivered purchase; 409 duplicate |
| GET `/api/reviews/eligibility/:productId` | User | | `{eligible}` |

</details>

<details>
<summary><b>Admin endpoints</b></summary>

| Method and path | Input | Response and notes |
|---|---|---|
| GET `/api/admin/me` | | `{isAdmin}` |
| GET `/api/admin/analytics` | | Overview, money, trend, best sellers, statuses |
| GET, POST `/api/admin/products` · PUT, DELETE `/api/admin/products/:id` | Product fields | DELETE deactivates; PUT `{is_active:true}` reactivates |
| POST `/api/admin/products/image` | multipart `image` up to 5 MB | `{url}` |
| GET `/api/admin/orders` | `?status=` | Orders with customer details |
| PATCH `/api/admin/orders/:id/status` | `{status}` | Allowed: confirmed → processing → shipped → delivered |
| POST `/api/admin/orders/:id/cod-collected` | | COD → paid |
| POST `/api/admin/orders/:id/cancel` | | Cancel and restock |
| POST `/api/admin/orders/:id/refund` | `{manual:true}` for COD | Razorpay refund; marked refunded only when Razorpay says *processed* |
| GET `/api/admin/reviews` · PATCH `/api/admin/reviews/:id` | `{status:approved\|hidden}` | Moderation |
| GET `/api/admin/notifications` · POST `/api/admin/notifications/retry` | | Email status and retry |

</details>

---

<a id="security"></a>
## 🛡️ Security

| Area | What protects it |
|---|---|
| **Trust model** | Server-side validation everywhere; prices and totals only from the database |
| **Access control** | Admin role checked per request in the database; ownership checks on orders and PDFs; RLS on every table |
| **Secrets** | Service-role key is server-only; every secret lives in `.env`, never in the frontend |
| **Privilege escalation** | A database trigger blocks role changes from API users |
| **Payments** | Razorpay HMAC verified with a constant-time compare; test keys only; idempotent confirmation using a row lock |
| **Abuse protection** | Rate limiting (global, payments and reviews, AI); CORS allow-list |
| **Frontend safety** | Output escaping in the UI; open-redirect-safe sign-in redirects |
| **AI** | Sees only product and policy data, plus the signed-in user's own orders |

---

## 🧪 Testing

See `tests/README.md`. Automated tests: `cd tests/automated && npm install && npm test` (backend smoke tests and UI), and `run-db-tests.sh` against a scratch PostgreSQL database.

---

<a id="troubleshooting"></a>
## 🩺 Troubleshooting

| Symptom | Fix |
|---|---|
| "Cannot reach the server" | Backend not running, wrong `API_BASE_URL`, or Render asleep (wait about a minute) |
| CORS error or "Origin not allowed" | Add the exact frontend origin to `FRONTEND_URLS` |
| "Online payment is not configured" | Set `rzp_test_` keys in `.env` and restart |
| Payment OK but "verification failed" | Wrong `RAZORPAY_KEY_SECRET` for that key id |
| No emails | Check `/api/health`; Admin → Emails shows the last error for each message |
| Email error "unrecognised IP address" | Brevo is blocking your server's IP: deactivate blocking for API keys, or authorize that IP |
| Email error about the sender | `BREVO_SENDER_EMAIL` must exactly match a sender you verified in Brevo |
| Emails arrive from an odd address or in spam | Free-mail senders are rewritten by Brevo; verify your own domain for production |
| Google login loops back | Missing Redirect URL in Supabase; check the Site URL |
| Admin page says "Admin access required" | Run the SQL in the admin provisioning section with the same email you sign in with |
| Dashboard says "Polling" | Realtime is not enabled for the tables, but everything still works |
| Image upload fails | Bucket `product-images` is missing, or the file is over 5 MB or the wrong type |

---

## 🗺️ Limitations and future work

Not covered: coupons, a returns workflow UI, tax-invoice compliance (GST), address book, wishlist, product variants, multi-image galleries, and email-based order tracking for guests. Abandoned Razorpay orders are cancelled automatically after about 30 minutes (stock is released), and stock is reserved when a Razorpay order is created. The in-memory rate limiter resets on restart and is per instance.

---

## 🎬 Demo script (10 minutes)

1. Show the architecture diagram above, then open `/api/health`.
2. As a guest: browse, search and filter, add to cart, refresh (the cart persists), click **Buy Now**, sign in, and return to checkout.
3. Pay with a Razorpay test card → confirmation page → download the PDF → show the email.
4. Place a COD order and show **COD / due on delivery**.
5. Admin dashboard: add a product with an image, change stock, watch the analytics update live, mark COD collected, then ship and deliver.
6. As the customer: review the delivered product. Try reviewing a product that was not delivered (blocked).
7. Ask the AI assistant for "laptop under 60000"; ask for an order status while signed out (it asks you to sign in).
8. Security points: server-side totals, RLS, signature verification and the role trigger. Run `tests/automated/run-db-tests.sh` to show there is no overselling.

---

<div align="center">

### 👨‍💻 Built by Fani (Boya Faneesh)

Computer Science student and frontend developer, creating web development content as **CodeWithFani**.

<a href="https://github.com/fani103"><img src="https://img.shields.io/badge/GitHub-fani103-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub profile" /></a>
<a href="https://electromart-rdma.onrender.com"><img src="https://img.shields.io/badge/Live_Demo-open_ElectroMart-A85A05?style=for-the-badge" alt="Open the live demo" /></a>

If this project helped you, consider giving the repository a ⭐

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:A85A05,100:10302D&height=110&section=footer" alt="" width="100%" />

</div>
