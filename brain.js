(() => {
  const VENNELA_MEMORY_KEY = "VENNELA_MEMORY_V1";
  const MAX_MEMORY_TURNS = 20;

  function loadMemory() {
    try {
      const raw = localStorage.getItem(VENNELA_MEMORY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item) => item && (item.role === "user" || item.role === "model") && typeof item.text === "string")
        .slice(-MAX_MEMORY_TURNS);
    } catch (_) {
      return [];
    }
  }

  function saveMemory(turns) {
    try {
      const sanitized = (Array.isArray(turns) ? turns : [])
        .filter((item) => item && (item.role === "user" || item.role === "model") && typeof item.text === "string")
        .slice(-MAX_MEMORY_TURNS);
      localStorage.setItem(VENNELA_MEMORY_KEY, JSON.stringify(sanitized));
    } catch (_) {
      // Ignore quota or storage errors
    }
  }

  function clearMemory() {
    try {
      localStorage.removeItem(VENNELA_MEMORY_KEY);
    } catch (_) {
      // Ignore storage errors
    }
  }

  function normalizeHistory(history) {
    if (!Array.isArray(history) || history.length === 0) {
      return loadMemory();
    }
    return history
      .filter((item) => item && (item.role === "user" || item.role === "model"))
      .map((item) => {
        if (typeof item.text === "string") {
          return { role: item.role, text: item.text };
        }
        if (Array.isArray(item.parts)) {
          const textOnly = item.parts
            .map((p) => (p && typeof p.text === "string" ? p.text : ""))
            .join("")
            .trim();
          return { role: item.role, text: textOnly };
        }
        return null;
      })
      .filter((item) => item && item.text);
  }

  function buildContents(historyTurns, userText, image) {
    const contents = historyTurns.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    }));

    const finalParts = [];
    if (userText && userText.trim()) {
      finalParts.push({ text: userText.trim() });
    }
    if (image && image.base64) {
      finalParts.push({
        inlineData: {
          mimeType: image.mimeType || "image/jpeg",
          data: image.base64,
        },
      });
    }
    if (finalParts.length === 0) {
      finalParts.push({ text: "" });
    }

    contents.push({
      role: "user",
      parts: finalParts,
    });

    return contents;
  }

  function extractReplyText(data) {
    const candidates = data && Array.isArray(data.candidates) ? data.candidates : [];
    for (const cand of candidates) {
      const parts = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
      const text = parts
        .map((p) => (p && typeof p.text === "string" ? p.text : ""))
        .join("")
        .trim();
      if (text) return text;
    }
    return "";
  }

  async function callSingle({ apiKey, model, systemPrompt, contents, tools, useTools, timeoutMs = 25000 }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        contents,
      };
      if (systemPrompt) {
        body.systemInstruction = {
          parts: [{ text: systemPrompt }],
        };
      }
      if (useTools && Array.isArray(tools) && tools.length > 0) {
        body.tools = tools;
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
        throw new Error(msg);
      }

      const reply = extractReplyText(data);
      if (!reply) {
        throw new Error("Empty response from model");
      }
      return reply;
    } finally {
      clearTimeout(timer);
    }
  }

  async function ask({
    apiKey,
    models = ["gemini-2.5-flash", "gemini-2.0-flash"],
    history = [],
    summary = "",
    state = {},
    userText = "",
    image = null,
    tools = null,
    allowTools = true,
  }) {
    if (!apiKey) {
      throw new Error("API key is missing");
    }

    const baseTurns = normalizeHistory(history);
    const mergedMemory = Array.isArray(state && state.memory) && state.memory.length > 0
      ? state.memory
      : baseTurns;

    const personaBuilder = window.VENNELA && window.VENNELA.Persona && window.VENNELA.Persona.buildSystemPrompt;
    const systemPrompt = typeof personaBuilder === "function"
      ? personaBuilder({ memory: mergedMemory, summary, state })
      : summary || "";

    const contents = buildContents(baseTurns, userText, image);
    const useTools = Boolean(allowTools && !image && tools);

    let lastError = null;
    for (const model of models) {
      try {
        const reply = await callSingle({
          apiKey,
          model,
          systemPrompt,
          contents,
          tools,
          useTools,
        });

        const nextTurns = [
          ...baseTurns,
          ...(userText && userText.trim() ? [{ role: "user", text: userText.trim() }] : []),
          { role: "model", text: reply },
        ].slice(-MAX_MEMORY_TURNS);

        saveMemory(nextTurns);
        return reply;
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error("All models failed");
  }

  window.VENNELA = window.VENNELA || {};
  window.VENNELA.Brain = {
    ask,
    loadMemory,
    saveMemory,
    clearMemory,
  };
})();
      
