/* =====================================================
   ElectroMart AI Assistant
   Floating icon + Full-page AI chat
   ===================================================== */

const AI_SUGGESTIONS = [
  "Find a product",
  "Find current offers",
  "Compare products",
  "Check product availability",
  "Recommend a laptop under 60000",
  "Explain product specifications",
  "Explain store policies",
  "Help with my order status"
];

const AI_WELCOME =
  "Hi! I'm the ElectroMart assistant. I can help you find products, offers, compare items and answer store-policy questions.";

const aiState = {
  history: [],
  busy: false
};

/* ---------- Escape HTML safely ---------- */

function aiEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

/* ---------- Initialize Lucide icons ---------- */

function renderAIIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

/* ---------- Full-page chat interface ---------- */

function buildChat(panel) {
  panel.innerHTML = `
    <header class="ai-head">
      <div class="ai-brand">
        <span class="ai-brand-icon">
          <i data-lucide="sparkles"></i>
        </span>
        <div>
          <b>ElectroMart Assistant</b>
          <small>Your AI shopping assistant</small>
        </div>
      </div>
    </header>

    <div class="ai-msgs" aria-live="polite"></div>

    <div class="suggest">
      ${AI_SUGGESTIONS.map(suggestion => `
        <button
          type="button"
          class="ai-suggestion"
          data-question="${aiEscape(suggestion)}"
        >${aiEscape(suggestion)}</button>
      `).join("")}
    </div>

    <form class="ai-input">
      <input
        type="text"
        maxlength="500"
        placeholder="Ask about products, offers, orders..."
        aria-label="Type your question"
        autocomplete="off"
        required
      >
      <button type="submit" class="ai-send" aria-label="Send message">
        <i data-lucide="send"></i>
      </button>
    </form>
  `;

  const messages = panel.querySelector(".ai-msgs");
  const form = panel.querySelector(".ai-input");
  const input = form.querySelector("input");
  const sendButton = form.querySelector(".ai-send");

  /* Add a chat message. */
  function addMessage(text, type = "bot", products = []) {
    const message = document.createElement("div");
    message.className = `msg ${type}`;

    const content = document.createElement("div");
    content.textContent = String(text ?? "");
    message.appendChild(content);

    if (Array.isArray(products)) {
      products.forEach(product => {
        if (!product || product.id == null || !product.name) return;

        const link = document.createElement("a");
        link.className = "ai-product-link";
        link.href =
          "product-details.html?id=" +
          encodeURIComponent(String(product.id));

        const price = Number(product.price);
        const priceText = Number.isFinite(price)
          ? " · " + new Intl.NumberFormat("en-IN", {
              style: "currency",
              currency: "INR",
              maximumFractionDigits: 0
            }).format(price)
          : "";

        link.textContent = String(product.name) + priceText;
        message.appendChild(link);
      });
    }

    messages.appendChild(message);
    messages.scrollTop = messages.scrollHeight;

    return message;
  }

  /* Show a typing animation. */
  function showTyping() {
    const typing = document.createElement("div");
    typing.className = "msg bot typing";
    typing.innerHTML = "<i></i><i></i><i></i>";

    messages.appendChild(typing);
    messages.scrollTop = messages.scrollHeight;

    return typing;
  }

  /* Send a message to the existing backend. */
  async function sendMessage(value) {
    const question = String(value ?? "").trim();

    if (!question || aiState.busy) return;

    if (typeof api !== "function") {
      addMessage(
        "The API helper is unavailable. Please check your shared JavaScript files.",
        "err"
      );
      return;
    }

    aiState.busy = true;
    input.disabled = true;
    sendButton.disabled = true;

    addMessage(question, "user");
    input.value = "";

    const typing = showTyping();

    try {
      const result = await api("/api/ai/chat", {
        method: "POST",
        auth: "optional",
        body: {
          message: question,
          history: aiState.history.slice(-6)
        }
      });

      typing.remove();

      const answer =
        typeof result?.answer === "string"
          ? result.answer
          : "Sorry, I could not generate an answer. Please try again.";

      addMessage(answer, "bot", result?.products);

      aiState.history.push(
        { role: "user", text: question },
        { role: "model", text: answer }
      );

      aiState.history = aiState.history.slice(-12);
    } catch (error) {
      typing.remove();

      const errorMessage = addMessage(
        error?.message || "Unable to connect. Please try again.",
        "err"
      );

      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "ai-retry";
      retry.textContent = "Retry";

      retry.addEventListener("click", () => {
        errorMessage.remove();
        sendMessage(question);
      });

      errorMessage.appendChild(retry);
    } finally {
      aiState.busy = false;
      input.disabled = false;
      sendButton.disabled = false;
      input.focus();
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    sendMessage(input.value);
  });

  panel.querySelectorAll(".ai-suggestion").forEach(button => {
    button.addEventListener("click", () => {
      const question = button.dataset.question;

      if (question === "Find a product") {
        addMessage(
          'What product are you looking for? For example, "wireless headphones" or "phone under 20000".',
          "bot"
        );
        input.focus();
        return;
      }

      sendMessage(question);
    });
  });

  renderAIIcons();
  addMessage(AI_WELCOME, "bot");
}

/* ---------- Page initialization ---------- */

document.addEventListener("DOMContentLoaded", () => {
  const page = document.body.dataset.page;

  /* Full-page AI assistant: ai.html */
  if (page === "ai") {
    const panel = document.getElementById("ai-page-panel");

    if (!panel) {
      console.error("ElectroMart AI: #ai-page-panel is missing.");
      return;
    }

    panel.classList.add("ai-panel", "ai-full-page");
    buildChat(panel);
    return;
  }

  /* Pages where the floating icon should be hidden. */
  if (
    ["signin", "signup", "forgot", "admin", "checkout"].includes(page)
  ) {
    return;
  }

  /* Prevent duplicate floating icons. */
  if (document.querySelector(".ai-fab")) return;

  /* Create ONLY the floating icon. */
  const button = document.createElement("button");

  button.type = "button";
  button.className = "ai-fab";
  button.setAttribute("aria-label", "Open AI assistant");
  button.setAttribute("title", "AI Assistant");
  button.innerHTML = '<i data-lucide="sparkles"></i>';

  button.addEventListener("click", () => {
    window.location.href = new URL(
      "ai.html",
      window.location.href
    ).href;
  });

  document.body.appendChild(button);
  renderAIIcons();
});