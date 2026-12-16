/* ElectroMart AI Assistant: floating button and full-page chat */

const AI_CARDS = [
  {
    icon: "laptop",
    title: "Find a laptop",
    text: "Under ₹60,000",
    q: "Recommend a laptop under 60000",
  },
  {
    icon: "tag",
    title: "Today's offers",
    text: "See current deals",
    q: "Find current offers",
  },
  {
    icon: "package",
    title: "My order",
    text: "Check its status",
    q: "Help with my order status",
  },
  {
    icon: "shield-check",
    title: "Store policies",
    text: "Returns and more",
    q: "Explain store policies",
  },
];
const AI_CHIPS = [
  "Compare products",
  "Check product availability",
  "Explain product specifications",
];

const aiState = { history: [], busy: false };

const aiEscape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

const renderAIIcons = () => window.lucide?.createIcons?.();

/* Safe formatting: escape first, then allow bold and bullets only */
const aiFormat = (text) =>
  aiEscape(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/^\s*[*-]\s+/gm, "• ");

function buildChat(panel) {
  panel.innerHTML = `
    <header class="ai-head">
      <span class="ai-avatar"><i data-lucide="sparkles"></i></span>
      <div><b>ElectroMart Assistant</b><small>Ask about products, offers and orders</small></div>
      <button type="button" class="ai-reset">New chat</button>
    </header>
    <div class="ai-msgs" aria-live="polite">
      <div class="ai-welcome">
        <h2>What are you shopping for?</h2>
        <p>Tell me your budget and how you'll use it, or start here.</p>
        <div class="ai-cards">
          ${AI_CARDS.map(
            (c) => `
            <button type="button" class="ai-card" data-q="${aiEscape(c.q)}">
              <i data-lucide="${c.icon}"></i><b>${aiEscape(c.title)}</b><span>${aiEscape(c.text)}</span>
            </button>`,
          ).join("")}
        </div>
      </div>
    </div>
    <div class="suggest">
      ${AI_CHIPS.map((c) => `<button type="button" class="ai-chip" data-q="${c}">${c}</button>`).join("")}
    </div>
    <form class="ai-input">
      <input type="text" maxlength="500" placeholder="e.g. earphones under 2000" aria-label="Type your question" autocomplete="off">
      <button type="submit" class="ai-send" aria-label="Send message"><i data-lucide="arrow-up"></i></button>
    </form>`;

  const messages = panel.querySelector(".ai-msgs");
  const welcome = panel.querySelector(".ai-welcome");
  const form = panel.querySelector(".ai-input");
  const input = form.querySelector("input");
  const send = form.querySelector(".ai-send");
  const reset = panel.querySelector(".ai-reset");

  function addMessage(text, type = "bot", products = []) {
    const msg = document.createElement("div");
    msg.className = `msg ${type}`;
    const body = document.createElement("div");
    if (type === "bot") body.innerHTML = aiFormat(text);
    else body.textContent = text;
    msg.appendChild(body);

    (Array.isArray(products) ? products : []).forEach((p) => {
      if (!p || p.id == null || !p.name) return;
      const price = Number(p.price);
      const link = document.createElement("a");
      link.className = "ai-product";
      link.href = "product-details.html?id=" + encodeURIComponent(p.id);
      link.innerHTML = `<b>${aiEscape(p.name)}</b>
        ${p.price != null && Number.isFinite(price) ? `<span>₹${price.toLocaleString("en-IN")}</span>` : ""}
        <small>View details</small>`;
      msg.appendChild(link);
    });

    messages.appendChild(msg);
    return msg;
  }

  const toBottom = () => (messages.scrollTop = messages.scrollHeight);

  async function ask(value, isRetry = false) {
    const question = String(value ?? "").trim();
    if (!question || aiState.busy) return;

    aiState.busy = true;
    send.disabled = reset.disabled = true;
    welcome.hidden = true;
    if (!isRetry) addMessage(question, "user");
    input.value = "";

    const typing = addMessage("", "typing");
    typing.innerHTML =
      "<i></i><i></i><i></i><span>Checking the catalogue</span>";
    toBottom();

    let timer;
    try {
      const result = await Promise.race([
        api("/api/ai/chat", {
          method: "POST",
          auth: "optional",
          body: { message: question, history: aiState.history.slice(-6) },
        }),
        new Promise((_, reject) => {
          timer = setTimeout(
            () =>
              reject(new Error("The server is taking too long. Please retry.")),
            45000,
          );
        }),
      ]);

      const answer =
        typeof result?.answer === "string"
          ? result.answer
          : "I couldn't generate an answer. Please try rephrasing.";
      typing.remove();
      const reply = addMessage(answer, "bot", result?.products);
      /* show the start of the reply, not its end */
      messages.scrollTop +=
        reply.getBoundingClientRect().top -
        messages.getBoundingClientRect().top -
        12;

      aiState.history = [
        ...aiState.history,
        { role: "user", text: question },
        { role: "model", text: answer },
      ].slice(-12);
    } catch (error) {
      typing.remove();
      const failed = addMessage(
        error?.message || "Unable to connect. Please try again.",
        "err",
      );
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "ai-retry";
      retry.textContent = "Retry";
      retry.onclick = () => {
        failed.remove();
        ask(question, true);
      };
      failed.appendChild(retry);
      toBottom();
    } finally {
      clearTimeout(timer);
      aiState.busy = false;
      send.disabled = reset.disabled = false;
      /* avoid reopening the keyboard on phones */
      if (matchMedia("(pointer: fine)").matches) input.focus();
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input.value);
  });
  panel
    .querySelectorAll("[data-q]")
    .forEach((b) => b.addEventListener("click", () => ask(b.dataset.q)));
  reset.addEventListener("click", () => {
    aiState.history = [];
    messages.querySelectorAll(".msg").forEach((m) => m.remove());
    welcome.hidden = false;
    messages.scrollTop = 0;
  });
  renderAIIcons();
}

document.addEventListener("DOMContentLoaded", () => {
  const page = document.body.dataset.page;

  if (page === "ai") {
    const panel = document.getElementById("ai-page-panel");
    if (!panel)
      return console.error("ElectroMart AI: #ai-page-panel is missing.");
    panel.classList.add("ai-panel");
    buildChat(panel);
    return;
  }

  if (["signin", "signup", "forgot", "admin", "checkout"].includes(page))
    return;
  if (document.querySelector(".ai-fab")) return;

  const button = document.createElement("button");
  button.type = "button";
  button.className = "ai-fab";
  button.setAttribute("aria-label", "Open AI assistant");
  button.innerHTML = '<i data-lucide="sparkles"></i>';
  button.onclick = () => (location.href = "ai.html");
  document.body.appendChild(button);
  renderAIIcons();
});
