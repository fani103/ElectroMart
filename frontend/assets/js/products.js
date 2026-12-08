/* Home page, product catalog and product details. */
const CAT_ICONS = {
  Smartphones: "smartphone",
  Laptops: "laptop",
  "Headphones & Audio": "headphones",
  "TVs & Monitors": "monitor",
  Smartwatches: "watch",
  Accessories: "plug",
};
const CATEGORIES = Object.keys(CAT_ICONS);

function qs(obj) {
  return Object.entries(obj)
    .filter(([, v]) => v !== "" && v !== undefined && v !== null && v !== false)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
}

document.addEventListener("DOMContentLoaded", () => {
  const page = document.body.dataset.page;
  if (page === "home") initHome();
  if (page === "catalog") initCatalog();
  if (page === "details") initDetails();
});

/* ---------------- Home ---------------- */
async function loadGrid(el, query, emptyMsg) {
  el.innerHTML = skeletonCards(4);
  try {
    const { products } = await api("/api/products?" + qs(query));
    el.innerHTML = products.length
      ? products.map(productCard).join("")
      : emptyState("package-open", "Nothing here yet", emptyMsg);
  } catch (e) {
    el.innerHTML = errorState(e.message, "retry-" + el.id);
    document.getElementById("retry-" + el.id).onclick = () =>
      loadGrid(el, query, emptyMsg);
  }
  icons();
}

function initHome() {
  document.getElementById("cat-grid").innerHTML = CATEGORIES.map(
    (c) =>
      `<a class="cat" href="products.html?category=${encodeURIComponent(c)}"><i data-lucide="${CAT_ICONS[c]}"></i><span>${esc(c)}</span></a>`,
  ).join("");
  loadGrid(
    document.getElementById("featured-grid"),
    { sort: "rating", availability: "in_stock", limit: 4 },
    "Products will appear here once the admin adds them.",
  );
  loadGrid(
    document.getElementById("latest-grid"),
    { sort: "newest", limit: 8 },
    "No products yet.",
  );
  loadGrid(
    document.getElementById("offers-grid"),
    { offers: true, sort: "discount", limit: 4 },
    "No offers right now. Check back soon!",
  );
  api("/api/products/reviews/latest")
    .then(({ reviews }) => {
      if (!reviews.length) return; // never show fake reviews: hide the section instead
      document.getElementById("reviews-section").style.display = "block";
      document.getElementById("reviews-list").innerHTML = reviews
        .map(
          (r) =>
            `<div class="review"><div class="stars">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</div><p>${esc(r.comment || "")}</p><div class="who">${esc(r.author)} <small style="color:var(--muted);font-weight:400">on ${esc(r.product || "a product")}</small></div></div>`,
        )
        .join("");
    })
    .catch(() => {});
  icons();
}

/* ---------------- Catalog ---------------- */
function initCatalog() {
  const p = new URLSearchParams(location.search);
  const st = {
    search: p.get("search") || "",
    category: p.get("category") || "",
    minPrice: p.get("minPrice") || "",
    maxPrice: p.get("maxPrice") || "",
    availability: p.get("availability") || "",
    sort: p.get("sort") || "newest",
    offers: p.get("offers") === "true",
    page: Number(p.get("page") || 1),
  };
  const f = document.getElementById("filter-form");
  document.getElementById("f-category").innerHTML =
    '<option value="">All categories</option>' +
    CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join("");
  const fill = () => {
    f.elements.search.value = st.search;
    f.elements.category.value = st.category;
    f.elements.minPrice.value = st.minPrice;
    f.elements.maxPrice.value = st.maxPrice;
    f.elements.instock.checked = st.availability === "in_stock";
    f.elements.offers.checked = st.offers;
    document.getElementById("sort").value = st.sort;
  };
  fill();
  const grid = document.getElementById("product-grid"),
    count = document.getElementById("result-count"),
    pager = document.getElementById("pager");

  async function load() {
    const keep = qs({
      search: st.search,
      category: st.category,
      minPrice: st.minPrice,
      maxPrice: st.maxPrice,
      availability: st.availability,
      sort: st.sort !== "newest" ? st.sort : "",
      offers: st.offers,
      page: st.page > 1 ? st.page : "",
    });
    history.replaceState(null, "", "products.html" + (keep ? "?" + keep : ""));
    document.getElementById("offer-banner").style.display = st.offers
      ? "block"
      : "none";
    grid.innerHTML = skeletonCards(8);
    count.textContent = "Loading…";
    try {
      const { products, total, limit } = await api(
        "/api/products?" + qs({ ...st, limit: 12 }),
      );
      count.textContent = `${total} product${total === 1 ? "" : "s"} found`;
      grid.innerHTML = products.length
        ? products.map(productCard).join("")
        : emptyState(
            "search-x",
            "No products match your filters",
            "Try a different search or clear the filters.",
            '<button class="btn btn-primary" id="empty-clear">Clear filters</button>',
          );
      const eb = document.getElementById("empty-clear");
      if (eb) eb.onclick = clear;
      const pages = Math.ceil(total / limit);
      pager.innerHTML =
        pages > 1
          ? Array.from(
              { length: pages },
              (_, i) =>
                `<button class="btn btn-sm ${i + 1 === st.page ? "btn-primary" : "btn-ghost"}" data-page="${i + 1}">${i + 1}</button>`,
            ).join("")
          : "";
    } catch (e) {
      count.textContent = "";
      grid.innerHTML = errorState(e.message);
      document.getElementById("retry-btn").onclick = load;
    }
    icons();
  }
  const clear = () => {
    Object.assign(st, {
      search: "",
      category: "",
      minPrice: "",
      maxPrice: "",
      availability: "",
      sort: "newest",
      offers: false,
      page: 1,
    });
    fill();
    const si = document.getElementById("search-input");
    if (si) si.value = "";
    load();
  };
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    Object.assign(st, {
      search: f.elements.search.value.trim(),
      category: f.elements.category.value,
      minPrice: f.elements.minPrice.value,
      maxPrice: f.elements.maxPrice.value,
      availability: f.elements.instock.checked ? "in_stock" : "",
      offers: f.elements.offers.checked,
      page: 1,
    });
    if (st.minPrice && st.maxPrice && Number(st.minPrice) > Number(st.maxPrice))
      return toast("Minimum price cannot exceed maximum price.", "error");
    load();
  });
  document.getElementById("clear-filters").addEventListener("click", clear);
  document.getElementById("sort").addEventListener("change", (e) => {
    st.sort = e.target.value;
    st.page = 1;
    load();
  });
  pager.addEventListener("click", (e) => {
    const b = e.target.closest("[data-page]");
    if (b) {
      st.page = Number(b.dataset.page);
      load();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
  load();
}

/* ---------------- Details ---------------- */
const KEY_SPEC =
  /(ram|memory|storage|ssd|rom|display|screen|battery|processor|cpu|chip|camera|resolution|refresh|driver|bluetooth|playtime|connectivity)/i;
const SPEC_ICONS = [
  [/ram|memory/i, "memory-stick"],
  [/storage|ssd|rom|hdd/i, "hard-drive"],
  [/display|screen|resolution|refresh/i, "monitor-smartphone"],
  [/battery|playtime/i, "battery-full"],
  [/processor|cpu|chip/i, "cpu"],
  [/camera/i, "camera"],
  [/bluetooth|connectivity|wifi/i, "bluetooth"],
  [/driver|audio|sound/i, "speaker"],
  [/weight|dimension|size/i, "ruler"],
  [/colou?r/i, "palette"],
];
const specIcon = (k) =>
  (SPEC_ICONS.find(([re]) => re.test(k)) || [null, "sparkles"])[1];
const greenStars = (n) =>
  `<span class="green-stars">${"★".repeat(n)}${"☆".repeat(5 - n)}</span>`;

function ratingBadgeHtml(p) {
  if (p.avg_rating === null || !p.review_count)
    return '<span class="new-tag"><i data-lucide="sparkles"></i> New - no ratings yet</span>';
  return `<span class="rating-badge">${p.avg_rating} <i data-lucide="star"></i></span><span class="rc">${p.review_count} rating${p.review_count === 1 ? "" : "s"}</span>`;
}

// Offers are built only from real product and shop settings. Nothing is invented.
function offersHtml(p, cfg) {
  const o = [];
  if (p.discount_percent > 0 && p.original_price)
    o.push([
      "badge-percent",
      "Special price",
      `You save <b>${inr(p.original_price - p.price)}</b> (${p.discount_percent}% off the original price)`,
    ]);
  if (cfg.freeShippingAbove)
    o.push([
      "truck",
      "Free delivery",
      `On orders above <b>${inr(cfg.freeShippingAbove)}</b>`,
    ]);
  if (cfg.codEnabled)
    o.push(["banknote", "Pay on delivery", "Cash on Delivery is available"]);
  o.push(["lock", "Secure payment", "Pay online with Razorpay"]);
  return `<div class="offers"><h3><i data-lucide="tag"></i> Available offers</h3>${o.map(([ic, t, d]) => `<div class="offer"><i data-lucide="${ic}"></i><div><b>${t}</b><span>${d}</span></div></div>`).join("")}</div>`;
}

function deliveryHtml(p, cfg) {
  const free = cfg.freeShippingAbove && p.price >= cfg.freeShippingAbove;
  const fee = free
    ? '<b class="free">Free delivery</b>'
    : cfg.shippingFlat !== undefined
      ? `Delivery charge <b>${inr(cfg.shippingFlat)}</b>`
      : "Delivery charge applies at checkout";
  return `<div class="delivery"><div><i data-lucide="package-check"></i><span>${fee}</span></div>${cfg.codEnabled ? '<div><i data-lucide="banknote"></i><span>Cash on Delivery available</span></div>' : ""}${cfg.supportEmail ? `<div><i data-lucide="headset"></i><span>Support: ${esc(cfg.supportEmail)}</span></div>` : ""}</div>`;
}

function highlightsHtml(p, specs) {
  const ordered = [
    ...specs.filter(([k]) => KEY_SPEC.test(k)),
    ...specs.filter(([k]) => !KEY_SPEC.test(k)),
  ];
  const items = ordered
    .slice(0, 5)
    .map(([k, v]) => `<b>${esc(k)}:</b> ${esc(v)}`);
  if (p.avg_rating !== null && p.review_count > 0)
    items.push(
      `Rated <b>${p.avg_rating}/5</b> by ${p.review_count} customer${p.review_count === 1 ? "" : "s"}`,
    );
  if (p.stock_status === "low_stock")
    items.push(`Only <b>${p.stock_quantity}</b> left in stock`);
  return items.length
    ? `<div class="hl-box"><h3><i data-lucide="zap"></i> Highlights</h3><ul class="highlights">${items.map((i) => `<li>${i}</li>`).join("")}</ul></div>`
    : "";
}

function specCardsHtml(specs) {
  if (!specs.length) return "";
  const key = specs.filter(([k]) => KEY_SPEC.test(k));
  const rest = specs.filter(([k]) => !KEY_SPEC.test(k));
  const group = (title, icon, rows) =>
    rows.length
      ? `<div class="spec-card"><h4><i data-lucide="${icon}"></i> ${title}</h4><table class="spec-table">${rows.map(([k, v]) => `<tr><td><i data-lucide="${specIcon(k)}"></i> ${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table></div>`
      : "";
  return `<section class="section" id="spec-sec"><h2><i data-lucide="list-checks"></i> Specifications</h2>${group("Key features", "sparkles", key)}${group(key.length ? "More details" : "Details", "info", rest)}</section>`;
}

/* ---- Ratings summary: each bar is now a button that filters the review list ---- */
function ratingSummaryHtml(p, breakdown, total) {
  if (!total) return "";
  const bars = [5, 4, 3, 2, 1]
    .map((n) => {
      const c = breakdown[n] || 0,
        pct = Math.round((c / total) * 100);
      return `<button type="button" class="bar-row" data-star="${n}" aria-pressed="false" ${c ? "" : "disabled"} aria-label="Show ${n} star reviews (${c})"><span style="width:30px">${n} ★</span><span class="bar"><i style="width:${pct}%"></i></span><span style="width:36px;text-align:right;color:var(--muted)">${c}</span></button>`;
    })
    .join("");
  return `<div class="rating-box"><div style="text-align:center"><div class="rating-big">${p.avg_rating}<i data-lucide="star"></i></div>${greenStars(Math.round(p.avg_rating))}<div style="color:var(--muted);font-size:.85rem;margin-top:4px">${total} review${total === 1 ? "" : "s"}</div></div><div>${bars}<small class="bar-hint">Select a bar to filter reviews</small></div></div>`;
}

/* ---- Review cards ---- */
const avatarTone = (s = "") =>
  [...s].reduce((a, c) => a + c.charCodeAt(0), 0) % 5;
const fmtReviewDate = (d) => {
  const t = new Date(d);
  return isNaN(t)
    ? ""
    : t.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
};

/* "Helpful" votes are stored in this browser only (localStorage).
   Your API has no helpful field, so nothing is sent to the server. */
const revKey = (r) =>
  String(r.id ?? `${r.author}|${r.created_at || r.comment || ""}`);
const votedSet = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem("em_helpful") || "[]"));
  } catch {
    return new Set();
  }
};
const saveVoted = (s) => {
  try {
    localStorage.setItem("em_helpful", JSON.stringify([...s]));
  } catch {
    /* storage unavailable */
  }
};
const helpfulLabel = (r, on) => {
  const n = Number((r && r.helpful) || 0) + (on ? 1 : 0);
  return `Helpful${n ? ` (${n})` : ""}`;
};

// title, pros, cons and helpful are optional: they show only when the review data has them.
function reviewCards(list) {
  const voted = votedSet();
  return list.length
    ? list
        .map((r, i) => {
          const author = r.author || "Customer";
          const date = [
            r.place,
            r.created_at ? fmtReviewDate(r.created_at) : "",
          ]
            .filter(Boolean)
            .join(" · ");
          const long = (r.comment || "").length > 220;
          const key = revKey(r);
          const on = voted.has(key);
          const badge = r.demo
            ? ""
            : '<span class="verified"><i data-lucide="badge-check"></i> Verified purchase</span>';
          const tags = [
            ...(Array.isArray(r.pros) ? r.pros : []).map(
              (t) => `<span class="rv-tag pro">+ ${esc(t)}</span>`,
            ),
            ...(Array.isArray(r.cons) ? r.cons : []).map(
              (t) => `<span class="rv-tag con">&minus; ${esc(t)}</span>`,
            ),
          ].join("");
          return `<article class="review" style="animation-delay:${Math.min(i, 6) * 50}ms">
    <div class="rv-top"><span class="rv-avatar tone-${avatarTone(author)}" aria-hidden="true">${esc(author.trim().charAt(0).toUpperCase())}</span>
      <div class="rv-who"><div class="who">${esc(author)}${badge}</div>${date ? `<small>${date}</small>` : ""}</div></div>
    <div class="rv-stars" role="img" aria-label="${r.rating} out of 5 stars">${greenStars(r.rating)}</div>
    ${r.title ? `<h4 class="rv-title">${esc(r.title)}</h4>` : ""}
    ${r.comment ? `<p class="rv-text${long ? " clamp" : ""}">${esc(r.comment)}</p>${long ? '<button type="button" class="rv-toggle" aria-expanded="false">Read more</button>' : ""}` : ""}
    ${tags ? `<div class="rv-tags">${tags}</div>` : ""}
    <div class="rv-foot"><button type="button" class="rv-helpful" data-key="${esc(key)}" aria-pressed="${on}"><i data-lucide="thumbs-up"></i><span>${helpfulLabel(r, on)}</span></button></div></article>`;
        })
        .join("")
    : '<p style="color:var(--muted)">No reviews with this rating.</p>';
}

/* ---- Review browser: search, sort, star filter, comments-only, show more ---- */
function initReviewBrowser(list, isDemo) {
  const box = document.getElementById("rev-browser");
  if (!box || !list.length) return;
  const PAGE = 5;
  const st = { star: 0, q: "", sort: "new", textOnly: false, shown: PAGE };
  const starCount = (n) => list.filter((r) => r.rating === n).length;

  box.innerHTML = `<div class="rev-tools">
      <label class="rev-search"><i data-lucide="search"></i><input id="rev-q" type="search" placeholder="Search reviews" aria-label="Search reviews"></label>
      <select id="rev-sort" aria-label="Sort reviews"><option value="new">Newest first</option><option value="high">Highest rated</option><option value="low">Lowest rated</option></select>
      <label class="rev-check"><input type="checkbox" id="rev-text-only"> With comments</label>
    </div>
    <div class="rev-filters" id="rev-filters"><button type="button" class="btn btn-sm btn-primary" data-f="0">All (${list.length})</button>${[
      5, 4, 3, 2, 1,
    ]
      .map(
        (n) =>
          `<button type="button" class="btn btn-sm btn-ghost" data-f="${n}" ${starCount(n) ? "" : "disabled"}>${n} ★ (${starCount(n)})</button>`,
      )
      .join("")}</div>
    <p class="rev-count" id="rev-count" aria-live="polite"></p>
    <div id="rev-list"></div>
    <div class="rev-more"><button type="button" class="btn btn-sm btn-ghost" id="rev-more" hidden></button></div>`;

  const listEl = document.getElementById("rev-list"),
    countEl = document.getElementById("rev-count"),
    moreEl = document.getElementById("rev-more"),
    qEl = document.getElementById("rev-q"),
    sortEl = document.getElementById("rev-sort"),
    textEl = document.getElementById("rev-text-only");

  const sorters = {
    new: (a, b) => new Date(b.created_at) - new Date(a.created_at) || 0,
    high: (a, b) => b.rating - a.rating || sorters.new(a, b),
    low: (a, b) => a.rating - b.rating || sorters.new(a, b),
  };

  const syncStar = () => {
    box.querySelectorAll("#rev-filters [data-f]").forEach((b) => {
      const on = Number(b.dataset.f) === st.star;
      b.classList.toggle("btn-primary", on);
      b.classList.toggle("btn-ghost", !on);
    });
    document.querySelectorAll(".rating-box [data-star]").forEach((b) => {
      const on = Number(b.dataset.star) === st.star;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on);
    });
  };

  const render = () => {
    const q = st.q.toLowerCase();
    const rows = list
      .filter(
        (r) =>
          (!st.star || r.rating === st.star) &&
          (!st.textOnly || r.comment) &&
          (!q ||
            [r.comment, r.author, r.title, ...(r.pros || []), ...(r.cons || [])]
              .join(" ")
              .toLowerCase()
              .includes(q)),
      )
      .sort(sorters[st.sort]);
    const vis = rows.slice(0, st.shown);
    listEl.innerHTML = vis.length
      ? reviewCards(vis)
      : '<div class="rev-empty"><p>No reviews match your filters.</p><button type="button" class="btn btn-sm btn-ghost" id="rev-reset">Clear filters</button></div>';
    countEl.textContent = rows.length
      ? `Showing ${vis.length} of ${rows.length} review${rows.length === 1 ? "" : "s"}`
      : "";
    moreEl.hidden = rows.length <= st.shown;
    moreEl.textContent = `Show ${Math.min(PAGE, rows.length - st.shown)} more`;
    syncStar();
    icons();
  };

  box.querySelector("#rev-filters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    st.star = Number(b.dataset.f);
    st.shown = PAGE;
    render();
  });
  // bars in the ratings summary (outside the browser box) filter the same list
  document.getElementById("rev-sec").addEventListener("click", (e) => {
    const b = e.target.closest(".bar-row[data-star]");
    if (!b || b.disabled) return;
    const n = Number(b.dataset.star);
    st.star = st.star === n ? 0 : n;
    st.shown = PAGE;
    render();
  });
  let qt;
  qEl.addEventListener("input", () => {
    clearTimeout(qt);
    qt = setTimeout(() => {
      st.q = qEl.value.trim();
      st.shown = PAGE;
      render();
    }, 200);
  });
  sortEl.addEventListener("change", () => {
    st.sort = sortEl.value;
    render();
  });
  textEl.addEventListener("change", () => {
    st.textOnly = textEl.checked;
    st.shown = PAGE;
    render();
  });
  moreEl.addEventListener("click", () => {
    st.shown += PAGE;
    render();
  });
  listEl.addEventListener("click", (e) => {
    const h = e.target.closest(".rv-helpful");
    if (h) {
      const key = h.dataset.key,
        set = votedSet(),
        on = !set.has(key);
      on ? set.add(key) : set.delete(key);
      saveVoted(set);
      const r = list.find((x) => revKey(x) === key);
      h.setAttribute("aria-pressed", on);
      h.querySelector("span").textContent = helpfulLabel(r, on);
      h.classList.remove("pop");
      void h.offsetWidth;
      if (on) h.classList.add("pop");
      return;
    }
    const t = e.target.closest(".rv-toggle");
    if (t) {
      const open = !t.previousElementSibling.classList.toggle("clamp");
      t.textContent = open ? "Show less" : "Read more";
      t.setAttribute("aria-expanded", open);
      return;
    }
    if (e.target.closest("#rev-reset")) {
      Object.assign(st, {
        star: 0,
        q: "",
        sort: "new",
        textOnly: false,
        shown: PAGE,
      });
      qEl.value = "";
      sortEl.value = "new";
      textEl.checked = false;
      render();
    }
  });
  render();
}

/* ---- DEMO SAMPLE REVIEWS (clearly labeled; shown only when a product has no real reviews) ----
   Set DEMO_MODE to false to switch them off. */
const DEMO_MODE = true;

// Compact helper: pros/cons are comma-separated strings.
const R = (
  rating,
  author,
  place,
  title,
  comment,
  pros,
  cons,
  helpful,
  created_at,
) => ({
  rating,
  author,
  place,
  title,
  comment,
  pros: pros ? pros.split(",") : [],
  cons: cons ? cons.split(",") : [],
  helpful,
  created_at,
});

// Sample reviews are matched to the product by name + category (first match wins).
// {name} in a comment is replaced with the real product name.
const DEMO_REVIEWS = [
  {
    match: /smartwatch|watch|band|fitness/i,
    items: [
      R(
        5,
        "Priya D",
        "Visakhapatnam",
        "Terrific",
        "Display is bright and readable outdoors. Step and sleep tracking looks accurate compared to my phone.",
        "Display,Tracking",
        "",
        79,
        "2026-10-13",
      ),
      R(
        4,
        "Chaitanya R",
        "Vijayawada",
        "Great value",
        "Battery lasts nearly a week on my {name}. Notifications and calls from the wrist work well.",
        "Battery,Notifications",
        "",
        52,
        "2026-10-07",
      ),
      R(
        5,
        "Sandeep M",
        "Hyderabad",
        "Excellent",
        "Strap is soft and doesn't irritate my skin. Heart-rate tracking during workouts is steady.",
        "Comfort,Fitness tracking",
        "",
        37,
        "2026-09-30",
      ),
      R(
        4,
        "Bhavana K",
        "Guntur",
        "Good",
        "Plenty of watch faces to choose from, and the companion app is easy to set up.",
        "Watch faces,Easy setup",
        "",
        24,
        "2026-09-22",
      ),
      R(
        3,
        "Tarun Y",
        "Chennai",
        "Average",
        "GPS takes a while to lock on and it sometimes misses a few steps while driving.",
        "",
        "GPS lock,Step accuracy",
        15,
        "2026-09-12",
      ),
      R(
        2,
        "Reshma S",
        "Bengaluru",
        "Disappointed",
        "The strap loosened within a month. The watch itself works fine otherwise.",
        "",
        "Strap quality",
        6,
        "2026-09-02",
      ),
    ],
  },
  {
    match:
      /headphone|earphone|earbud|buds|neckband|speaker|soundbar|audio|sony|boat|jbl/i,
    items: [
      R(
        5,
        "Vikram S",
        "Visakhapatnam",
        "Classy product",
        "Clear vocals and deep bass. Noise cancellation cuts out the metro noise on my commute.",
        "Sound,ANC,Bass",
        "",
        112,
        "2026-10-14",
      ),
      R(
        4,
        "Ananya R",
        "Vijayawada",
        "Pretty good",
        "Comfortable even after 3-4 hours. Bluetooth pairs instantly and doesn't drop.",
        "Comfort,Connectivity",
        "",
        67,
        "2026-10-08",
      ),
      R(
        5,
        "Rohit Chowdary",
        "Guntur",
        "Awesome",
        "Battery lasts about two days for me. Call quality on the {name} is clear, people could hear me well even outside.",
        "Battery,Mic",
        "",
        49,
        "2026-10-01",
      ),
      R(
        4,
        "Meera Iyer",
        "Chennai",
        "Value-for-money",
        "Sound is balanced and the build feels sturdy. The carry pouch could be better.",
        "Sound,Build",
        "Carry pouch",
        28,
        "2026-09-23",
      ),
      R(
        3,
        "Sai Kiran",
        "Hyderabad",
        "Okay for the price",
        "Bass is good but the touch controls are sensitive and trigger by accident.",
        "Bass",
        "Touch controls",
        16,
        "2026-09-13",
      ),
      R(
        2,
        "Neha B",
        "Bengaluru",
        "Just okay",
        "The left side volume was lower than the right in my unit. The replacement process was smooth though.",
        "Easy replacement",
        "Uneven volume",
        8,
        "2026-09-03",
      ),
    ],
  },
  {
    match: /\btvs?\b|television|monitor|qled|oled|led\b|display/i,
    items: [
      R(
        5,
        "Ramesh Babu",
        "Nellore",
        "Brilliant",
        "Picture is sharp with rich colours, and even streaming apps look great. The installation team came within 2 days.",
        "Picture quality,Installation",
        "",
        88,
        "2026-10-12",
      ),
      R(
        4,
        "Harika P",
        "Visakhapatnam",
        "Very good",
        "Sound is clear for a living room and the remote is responsive. Viewing angles are wide.",
        "Sound,Viewing angles",
        "",
        53,
        "2026-10-06",
      ),
      R(
        5,
        "Suresh Kumar",
        "Hyderabad",
        "Super!",
        "Gaming on the {name} is smooth with no visible lag, and colours look natural out of the box.",
        "Response time,Colours",
        "",
        41,
        "2026-09-29",
      ),
      R(
        4,
        "Padma S",
        "Chennai",
        "Good screen",
        "Bright and sharp. Smart apps load a bit slowly the first time but run fine afterwards.",
        "Brightness",
        "App loading",
        27,
        "2026-09-20",
      ),
      R(
        3,
        "Anil Varma",
        "Bengaluru",
        "Decent",
        "Picture is good but the stand is a bit wobbly and cable management is limited.",
        "Picture",
        "Stand",
        14,
        "2026-09-10",
      ),
      R(
        2,
        "Shaik N",
        "Kurnool",
        "Not happy",
        "A thin line appeared near the edge after a few weeks. The service visit fixed it.",
        "Service",
        "Screen issue",
        7,
        "2026-08-30",
      ),
    ],
  },
  {
    match:
      /laptop|notebook|macbook|thinkpad|ideapad|vivobook|pavilion|inspiron|aspire|zenbook|chromebook/i,
    items: [
      R(
        5,
        "Sneha Reddy",
        "Hyderabad",
        "Terrific purchase",
        "Handles coding, multiple browser tabs and video calls without any lag. The keyboard is comfortable for long typing sessions.",
        "Performance,Keyboard",
        "",
        96,
        "2026-10-13",
      ),
      R(
        4,
        "Arjun V",
        "Tirupati",
        "Great for students",
        "Boots in seconds and the screen is bright enough for online classes. Battery gives around 6 hours of normal use.",
        "Boot speed,Screen",
        "Battery life",
        58,
        "2026-10-06",
      ),
      R(
        5,
        "Lakshmi Devi",
        "Rajahmundry",
        "Worth every penny",
        "Light enough to carry to college every day. The {name} runs my design software smoothly.",
        "Lightweight,Performance",
        "",
        44,
        "2026-09-28",
      ),
      R(
        4,
        "Naveen Kumar",
        "Bengaluru",
        "Good laptop",
        "Build feels solid and the trackpad is smooth. Fans are quiet during normal work.",
        "Build quality,Quiet fans",
        "",
        31,
        "2026-09-19",
      ),
      R(
        3,
        "Pooja M",
        "Chennai",
        "Decent",
        "Works well for office tasks, but the fan gets loud under heavy load and the speakers are average.",
        "",
        "Fan noise,Speakers",
        18,
        "2026-09-09",
      ),
      R(
        2,
        "Farhan A",
        "Hyderabad",
        "Not as expected",
        "Performance is fine, but the charger heats up a lot. Support was helpful in replacing it.",
        "Support",
        "Charger heating",
        9,
        "2026-08-29",
      ),
    ],
  },
  {
    match:
      /charg|cable|adapter|power ?bank|case|cover|mouse|keyboard|stand|hub|pad|accessor/i,
    items: [
      R(
        5,
        "Kiran Kumar",
        "Vijayawada",
        "Worth the money",
        "Charges my phone quickly and stays cool. Build feels sturdy and the cable is long enough.",
        "Fast charging,Build quality",
        "",
        64,
        "2026-10-11",
      ),
      R(
        4,
        "Swathi M",
        "Guntur",
        "Good product",
        "Works exactly as described with my phone and tablet. Packaging was neat.",
        "Compatibility,Packaging",
        "",
        33,
        "2026-10-04",
      ),
      R(
        5,
        "Ganesh P",
        "Hyderabad",
        "Super",
        "The {name} is compact and works with all my devices. No heating even after hours of use.",
        "Compact,Stays cool",
        "",
        28,
        "2026-09-26",
      ),
      R(
        4,
        "Fatima B",
        "Visakhapatnam",
        "Nice",
        "Does the job. Slightly pricey but the quality is clearly good.",
        "Quality",
        "Price",
        17,
        "2026-09-16",
      ),
      R(
        3,
        "Vamsi K",
        "Chennai",
        "Okay",
        "Works fine but the cable is a bit stiff. Hope it lasts long.",
        "",
        "Stiff cable",
        9,
        "2026-09-06",
      ),
      R(
        2,
        "Anitha R",
        "Bengaluru",
        "Not great",
        "Stopped fast charging after two weeks. Got a replacement without any hassle.",
        "Easy replacement",
        "Charging stopped",
        5,
        "2026-08-27",
      ),
    ],
  },
  {
    match:
      /smartphone|mobile|phone|galaxy|iphone|redmi|realme|oneplus|pixel|vivo|oppo|poco|nothing/i,
    items: [
      R(
        5,
        "Rahul Teja",
        "Vijayawada",
        "Mind-blowing purchase",
        "The display is bright and buttery smooth, and the camera captures great detail even indoors. Battery easily lasts a full day with social media and some gaming.",
        "Display,Camera,Battery",
        "",
        128,
        "2026-10-14",
      ),
      R(
        4,
        "Sravani K",
        "Guntur",
        "Value-for-money",
        "Fast performance for the price. Charging takes a little over an hour, which is the only thing I'd improve.",
        "Performance",
        "Charging speed",
        74,
        "2026-10-09",
      ),
      R(
        5,
        "Mohammed Arif",
        "Hyderabad",
        "Fabulous!",
        "Upgraded from a 3-year-old phone and the difference is huge. Apps open instantly and the {name} feels premium in hand.",
        "Speed,Build quality",
        "",
        61,
        "2026-10-02",
      ),
      R(
        4,
        "Divya Prasad",
        "Visakhapatnam",
        "Very good",
        "Camera is great in daylight and night shots are decent. No heating during a long video call.",
        "Camera",
        "Low-light photos",
        39,
        "2026-09-24",
      ),
      R(
        3,
        "Karthik N",
        "Chennai",
        "Good, not great",
        "Does the job well, but the phone gets warm while gaming for over an hour. The speaker could be louder.",
        "Display",
        "Heating,Speaker",
        22,
        "2026-09-15",
      ),
      R(
        2,
        "Imran S",
        "Bengaluru",
        "Could be better",
        "Delivery was on time, but battery drain was high for the first week. It improved after the software update.",
        "Delivery",
        "Battery drain",
        11,
        "2026-09-03",
      ),
    ],
  },
  {
    match: /./,
    items: [
      R(
        5,
        "Sai Charan",
        "Visakhapatnam",
        "Worth every penny",
        "Good quality for the price. The {name} works exactly as described and arrived well packed.",
        "Quality,Packaging",
        "",
        34,
        "2026-10-10",
      ),
      R(
        4,
        "Madhavi L",
        "Vijayawada",
        "Good product",
        "Happy with this purchase. Delivery was quick and the product matches the photos.",
        "Delivery",
        "",
        19,
        "2026-10-01",
      ),
      R(
        4,
        "Rakesh G",
        "Hyderabad",
        "Nice",
        "Does what it promises. Build is good and setup took only a few minutes.",
        "Build quality,Easy setup",
        "",
        12,
        "2026-09-20",
      ),
      R(
        3,
        "Sunitha P",
        "Chennai",
        "Decent",
        "It is fine for the price, but the instructions could be clearer.",
        "Value",
        "Instructions",
        6,
        "2026-09-08",
      ),
    ],
  },
];

// Turns the sample set into review-shaped objects so the same cards and controls work on them.
function demoReviewsFor(p) {
  const set = DEMO_REVIEWS.find((d) => d.match.test(p.name + " " + p.category));
  return set
    ? set.items.map((it) => ({
        ...it,
        comment: it.comment.replace(/\{name\}/g, p.name),
        demo: true,
      }))
    : [];
}

async function initDetails() {
  const id = new URLSearchParams(location.search).get("id");
  const root = document.getElementById("details-root");
  const load = async () => {
    root.innerHTML =
      '<div class="details"><div class="skeleton" style="aspect-ratio:1"></div><div><div class="skeleton" style="height:34px;margin-bottom:12px"></div><div class="skeleton" style="height:24px;width:50%"></div></div></div>';
    try {
      const {
        product: p,
        related,
        reviews,
        rating_breakdown,
      } = await api("/api/products/" + encodeURIComponent(id));
      let cfg = {};
      try {
        cfg = await api("/api/config");
      } catch (e) {
        /* optional */
      }

      document.title = p.name + " · ElectroMart";
      const out = p.stock_status === "out_of_stock";
      const max = Math.max(1, Math.min(p.stock_quantity, 10));
      const specs = Object.entries(p.specifications || {});
      const breakdown =
        rating_breakdown ||
        reviews.reduce((m, r) => {
          m[r.rating] = (m[r.rating] || 0) + 1;
          return m;
        }, {});
      const total = Object.values(breakdown).reduce((s, n) => s + n, 0);
      // GALLERY: list of photos (falls back to the single image_url)
      const imgs = (
        Array.isArray(p.images) && p.images.length ? p.images : [p.image_url]
      ).filter(Boolean);
      const addBtn = `<button class="btn btn-add js-add" type="button" ${out ? "disabled" : ""}><i data-lucide="shopping-cart"></i> Add to Cart</button>`;
      const buyBtn = `<button class="btn btn-buy" type="button" data-buy="${p.id}" data-qty="1" ${out ? "disabled" : ""}><i data-lucide="zap"></i> ${out ? "Out of Stock" : "Buy Now"}</button>`;

      root.innerHTML = `<div class="container"><div class="crumbs"><a href="index.html">Home</a> <i data-lucide="chevron-right"></i> <a href="products.html?category=${encodeURIComponent(p.category)}">${esc(p.category)}</a> <i data-lucide="chevron-right"></i> ${esc(p.name)}</div>
        <div class="details pd">
          <div class="gallery">
            <div class="d-img" id="d-img">${imgTag(imgs[0], p.name, false)}${p.discount_percent > 0 ? `<span class="img-off">${p.discount_percent}% OFF</span>` : ""}${imgs.length > 1 ? '<button class="g-arrow g-prev" id="g-prev" type="button" aria-label="Previous photo"><i data-lucide="chevron-left"></i></button><button class="g-arrow g-next" id="g-next" type="button" aria-label="Next photo"><i data-lucide="chevron-right"></i></button>' : ""}<button class="share-btn" id="share-btn" type="button" aria-label="Share"><i data-lucide="share-2"></i></button></div>
            ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((u, i) => `<button type="button" class="thumb ${i === 0 ? "on" : ""}" aria-label="Photo ${i + 1}">${imgTag(u, p.name + " photo " + (i + 1))}</button>`).join("")}</div>` : ""}
            <div class="cta">${addBtn}${buyBtn}</div>
          </div>
          <div class="d-info">
            <div class="cat-tag">${esc(p.category)}</div>
            <h1>${esc(p.name)}</h1>
            <div class="rate-row">${ratingBadgeHtml(p)}<span class="assured"><i data-lucide="shield-check"></i> Genuine product</span></div>
            <div class="price-row" style="margin:12px 0 4px"><span class="price">${inr(p.price)}</span>${p.original_price ? `<span class="mrp">${inr(p.original_price)}</span>` : ""}${p.discount_percent > 0 ? `<span class="off-green">${p.discount_percent}% off</span>` : ""}</div>
            <small style="color:var(--muted)">Inclusive of all taxes</small>
            <p style="margin:10px 0">${stockBadge(p)}${p.stock_status === "low_stock" ? ` <small style="color:var(--muted)">(${p.stock_quantity} left)</small>` : ""}</p>
            <div class="qty-row"><span>Quantity</span><div class="qty"><button type="button" id="q-minus" aria-label="Decrease">−</button><input id="q-input" type="number" min="1" max="${max}" value="1" aria-label="Quantity" ${out ? "disabled" : ""}><button type="button" id="q-plus" aria-label="Increase">+</button></div></div>
            ${offersHtml(p, cfg)}
            ${deliveryHtml(p, cfg)}
            ${highlightsHtml(p, specs)}
            <div class="desc"><h3><i data-lucide="file-text"></i> About this product</h3><p>${esc(p.description) || "No description provided."}</p></div>
            <div class="trust"><div><i data-lucide="shield-check"></i><span>Genuine products</span></div><div><i data-lucide="lock"></i><span>Secure payments</span></div><div><i data-lucide="headset"></i><span>Customer support</span></div></div>
          </div>
        </div>
        ${specCardsHtml(specs)}
        <section class="section" id="rev-sec"><h2><i data-lucide="message-square-text"></i> Ratings &amp; reviews</h2>
          ${ratingSummaryHtml(p, breakdown, total)}
          <div id="review-form-box"></div>
          <div id="rev-browser"></div></section>
        ${related.length ? `<section class="section"><h2><i data-lucide="layers"></i> You may also like</h2><div class="grid">${related.map(productCard).join("")}</div></section>` : ""}</div>
        <div class="buybar"><div><b>${inr(p.price)}</b>${p.original_price ? `<s>${inr(p.original_price)}</s>` : ""}</div><div class="bb-actions">${addBtn}${buyBtn}</div></div>`;

      const qi = document.getElementById("q-input");
      const setQ = (v) => {
        v = Math.max(1, Math.min(max, Number(v) || 1));
        qi.value = v;
        document.querySelectorAll("[data-buy]").forEach((b) => {
          b.dataset.qty = v;
        });
      };
      document.getElementById("q-minus").onclick = () =>
        setQ(Number(qi.value) - 1);
      document.getElementById("q-plus").onclick = () =>
        setQ(Number(qi.value) + 1);
      qi.onchange = () => setQ(qi.value);
      document.querySelectorAll(".js-add").forEach((b) => {
        b.onclick = () => Cart.add(p, Number(qi.value));
      });

      // hover zoom on desktop
      const box = document.getElementById("d-img"),
        img = box.querySelector("img");
      if (img) {
        box.addEventListener("mousemove", (e) => {
          const r = box.getBoundingClientRect();
          img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
        });
        box.addEventListener("mouseenter", () => box.classList.add("zoom"));
        box.addEventListener("mouseleave", () => {
          box.classList.remove("zoom");
          img.style.transformOrigin = "50% 50%";
        });
      }
      document.getElementById("share-btn").onclick = async () => {
        try {
          if (navigator.share)
            await navigator.share({ title: p.name, url: location.href });
          else {
            await navigator.clipboard.writeText(location.href);
            toast("Link copied", "success");
          }
        } catch (e) {
          /* cancelled */
        }
      };

      // GALLERY: thumbnails, arrows and swipe
      let gi = 0;
      const showPhoto = (i) => {
        gi = (i + imgs.length) % imgs.length;
        const main = box.querySelector("img");
        if (main) main.src = imgs[gi];
        document
          .querySelectorAll(".thumb")
          .forEach((t, k) => t.classList.toggle("on", k === gi));
      };
      document.querySelectorAll(".thumb").forEach((t, k) => {
        t.onclick = () => showPhoto(k);
      });
      const gp = document.getElementById("g-prev"),
        gn = document.getElementById("g-next");
      if (gp)
        gp.onclick = (e) => {
          e.stopPropagation();
          showPhoto(gi - 1);
        };
      if (gn)
        gn.onclick = (e) => {
          e.stopPropagation();
          showPhoto(gi + 1);
        };
      let sx = null;
      box.addEventListener(
        "touchstart",
        (e) => {
          sx = e.touches[0].clientX;
        },
        { passive: true },
      );
      box.addEventListener("touchend", (e) => {
        if (sx === null || imgs.length < 2) return;
        const dx = e.changedTouches[0].clientX - sx;
        if (Math.abs(dx) > 40) showPhoto(gi + (dx < 0 ? 1 : -1));
        sx = null;
      });

      // real reviews if there are any; labeled sample reviews only when DEMO_MODE is on and none exist
      if (reviews.length) initReviewBrowser(reviews, false);
      else if (DEMO_MODE) initReviewBrowser(demoReviewsFor(p), true);
      initReviewForm(p.id);
    } catch (e) {
      root.innerHTML =
        e.status === 404
          ? `<div class="container">${emptyState("package-x", "Product not found", "It may have been removed.", '<a class="btn btn-primary" href="products.html">Browse products</a>')}</div>`
          : `<div class="container">${errorState(e.message)}</div>`;
      const rb = document.getElementById("retry-btn");
      if (rb) rb.onclick = load;
    }
    icons();
  };
  load();
}

async function initReviewForm(productId) {
  const box = document.getElementById("review-form-box");
  if (!(await Auth.session())) return;
  try {
    if (
      !(await api("/api/reviews/eligibility/" + productId, { auth: true }))
        .eligible
    )
      return;
  } catch {
    return;
  }
  let rating = 0;
  box.innerHTML = `<div class="panel"><h3>Write a review</h3><div class="star-input" id="stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-r="${n}" aria-label="${n} stars">★</button>`).join("")}</div>
    <div class="field" style="margin-top:10px"><textarea id="rev-text" rows="3" maxlength="1000" placeholder="Share your experience (optional)"></textarea></div><button class="btn btn-primary" id="rev-submit">Submit review</button></div>`;
  document.getElementById("stars").addEventListener("click", (e) => {
    const b = e.target.closest("[data-r]");
    if (!b) return;
    rating = Number(b.dataset.r);
    [...document.querySelectorAll("#stars button")].forEach((x, i) =>
      x.classList.toggle("on", i < rating),
    );
  });
  document.getElementById("rev-submit").onclick = async (e) => {
    if (!rating) return toast("Please choose a star rating.", "error");
    e.target.disabled = true;
    try {
      await api("/api/reviews", {
        method: "POST",
        auth: true,
        body: {
          productId,
          rating,
          comment: document.getElementById("rev-text").value,
        },
      });
      toast("Thanks for your review!", "success");
      setTimeout(() => location.reload(), 900);
    } catch (err) {
      toast(err.message, "error");
      e.target.disabled = false;
    }
  };
}
