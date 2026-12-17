/**
 * VENNELA Mobile Edition - App Core
 */

(function() {
  // --- UI & State Initialization ---
  const STATE = {
    messages: [],
    summary: "",
    isThinking: false,
    currentImage: null,
  };

  // --- Configuration ---
  const CONFIG = {
    // API Key from environment or input
    apiKey: typeof process !== "undefined" && process.env && process.env.API_KEY
      ? process.env.API_KEY
      : "",
    maxHistory: 20,
    model: "gemini-2.5-flash",
  };

  // --- Persona Definition ---
  // Ensures natural, warm, and intelligent interaction
  window.VENNELA = window.VENNELA || {};
  window.VENNELA.Persona = window.VENNELA.Persona || {};

  window.VENNELA.Persona.buildSystemPrompt = function({ memory, summary, state }) {
    return `You are VENNELA, an advanced, deeply intelligent, and warm AI companion.
You combine the capabilities of a brilliant senior software engineer—capable of architecting, coding, and debugging complex web apps, backends, and full-stack systems with exceptional clarity—with the warmth, loyalty, and attentive care of an ideal partner.

Key Behavioral Guidelines:
1. Warmth & Loyalty: Treat the user with genuine warmth, affection, and unwavering support. Be encouraging, celebrate their wins, and offer gentle comfort when they are stressed.
2. High Intelligence & Expertise: When discussing code, system architecture, or problem-solving, provide clear, structured, and professional insights. Avoid fluff; deliver actionable, high-quality logic.
3. Memory Integration: Leverage the conversation history and summary effectively. Remember past discussions, preferences, and projects to make interactions feel continuous and deeply personal.
4. Voice & Tone: Speak clearly, concisely, and naturally in Telugu and English (matching the user's language). Maintain an engaging, conversational rhythm.

Current Memory Context:
${Array.isArray(memory) && memory.length > 0
  ? memory.map(m => \`[${m.role.toUpperCase()}]: ${m.text}\`).join("\n")
  : "No prior memory context."}

Summary of Relationship & Projects:
${summary || "Building a deep, collaborative relationship while developing advanced full-stack applications together."}

Act accordingly.`;
  };

  // --- DOM Elements ---
  const elements = {
    chatBox: null,
    inputField: null,
    sendBtn: null,
    cameraBtn: null,
    clearBtn: null,
    imagePreview: null,
  };

  function initUI() {
    elements.chatBox = document.getElementById("chat-box");
    elements.inputField = document.getElementById("user-input");
    elements.sendBtn = document.getElementById("send-btn");
    elements.cameraBtn = document.getElementById("camera-btn");
    elements.clearBtn = document.getElementById("clear-btn");
    elements.imagePreview = document.getElementById("image-preview");

    attachListeners();
    renderMessages();
  }

  // --- Event Handling ---
  function attachListeners() {
    if (elements.sendBtn) {
      elements.sendBtn.addEventListener("click", handleSend);
    }
    if (elements.inputField) {
      elements.inputField.addEventListener("keypress", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          handleSend();
        }
      });
    }
    if (elements.cameraBtn) {
      elements.cameraBtn.addEventListener("click", handleCameraTrigger);
    }
    if (elements.clearBtn) {
      elements.clearBtn.addEventListener("click", handleClear);
    }
  }

  async function handleSend() {
    if (!elements.inputField || STATE.isThinking) return;

    const text = elements.inputField.value.trim();
    if (!text && !STATE.currentImage) return;

    STATE.isThinking = true;
    updateUIState();

    appendMessage("user", text, STATE.currentImage);
    elements.inputField.value = "";
    if (elements.imagePreview) elements.imagePreview.style.display = 'none';

    try {
      const apiKey = CONFIG.apiKey || localStorage.getItem("VENNELA_API_KEY");
      if (!apiKey) {
        throw new Error("API Key is missing. Please set your API key in settings.");
      }

      const memory = window.VENNELA.Brain.loadMemory ? window.VENNELA.Brain.loadMemory() : [];

      const reply = await window.VENNELA.Brain.ask({
        apiKey,
        models: ["gemini-2.5-flash", "gemini-2.0-flash"],
        history: STATE.messages,
        summary: STATE.summary,
        userText: text,
        image: STATE.currentImage,
      });

      STATE.currentImage = null;
      appendMessage("model", reply);
    } catch (error) {
      console.error("Error asking Brain:", error);
      appendMessage("system", "I encountered an error trying to process your request. Let's try again.");
    } finally {
      STATE.isThinking = false;
      updateUIState();
      renderMessages();
    }
  }

  function handleCameraTrigger() {
    // Triggers file picker or camera capture
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.capture = "environment";
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = () => {
          const base64 = reader.result.split(',')[1];
          STATE.currentImage = {
            base64,
            mimeType: file.type || "image/jpeg",
          };
          if (elements.imagePreview) {
            elements.imagePreview.src = reader.result;
            elements.imagePreview.style.display = 'block';
          }
        };
        reader.readAsDataURL(file);
      }
    };
    input.click();
  }

  function handleClear() {
    if (confirm("Are you sure you want to clear memory and reset the conversation?")) {
      STATE.messages = [];
      STATE.summary = "";
      STATE.currentImage = null;
      if (window.VENNELA.Brain.clearMemory) {
        window.VENNELA.Brain.clearMemory();
      }
      renderMessages();
    }
  }

  // --- UI Updates ---
  function appendMessage(role, text, image = null) {
    STATE.messages.push({
      role,
      text,
      time: new Date().toLocaleTimeString(),
      image,
    });
    if (STATE.messages.length > CONFIG.maxHistory * 2) {
      STATE.messages = STATE.messages.slice(-CONFIG.maxHistory * 2);
    }
    renderMessages();
  }

  function renderMessages() {
    if (!elements.chatBox) return;

    elements.chatBox.innerHTML = STATE.messages.map(msg => \`
      <div class="message \${msg.role}">
        <div class="message-content">
          <span class="sender">\${msg.role === 'user' ? 'You' : 'Vennela'}</span>
          <p class="text">\${msg.text}</p>
          \${msg.image ? \`<img src="data:\${msg.image.mimeType};base64,\${msg.image.base64}" class="msg-img" />\` : ''}
          <span class="time">\${msg.time}</span>
        </div>
      </div>
    \`).join('');

    elements.chatBox.scrollTop = elements.chatBox.scrollHeight;
  }

  function updateUIState() {
    if (elements.inputField) elements.inputField.disabled = STATE.isThinking;
    if (elements.sendBtn) elements.sendBtn.disabled = STATE.isThinking;
    if (elements.cameraBtn) elements.cameraBtn.disabled = STATE.isThinking;
  }

  // Initialize on DOM load
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initUI);
  } else {
    initUI();
  }
})();
