window.VENNELA = window.VENNELA || {};

window.VENNELA.Brain = (() => {
  const DEFAULT_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-2.5-flash-lite"
  ];
  const LAST_MODEL_KEY = "VENNELA_LAST_MODEL_V6";
  const TIMEOUT_MS = 14000;
  const COOLDOWN_MS = 60000;

  const dead = new Set();
  const cooldown = new Map();

  function resetHealth() {
    dead.clear();
    cooldown.clear();
  }

  function getLastModel() {
    try { return localStorage.getItem(LAST_MODEL_KEY) || ""; } catch { return ""; }
  }

  async function timedFetch(url, opts, ms, extSignal) {
    const ctrl = new AbortController();
    let timedOut = false;
    const tid = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms);
    const onAbort = () => ctrl.abort();
    if (extSignal) {
      if (extSignal.aborted) {
        clearTimeout(tid);
        const e = new Error("Aborted"); e.name = "AbortError"; throw e;
      }
      extSignal.addEventListener("abort", onAbort, { once: true });
    }
    try {
      return await fetch(url, { ...opts, signal: ctrl.signal });
    } catch (err) {
      if (timedOut) throw new Error("Request timed out");
      throw err;
    } finally {
      clearTimeout(tid);
      extSignal?.removeEventListener("abort", onAbort);
    }
  }

  function sanitizeContents(history) {
    const raw = (Array.isArray(history) ? history : [])
      .filter((h) => h && (h.role === "user" || h.role === "model") && Array.isArray(h.parts) && h.parts.length)
      .map((h) => ({ role: h.role, parts: h.parts.map((p) => ({ ...p })) }));
    while (raw.length && raw[0].role === "model") raw.shift();
    while (raw.length && raw[raw.length - 1].role === "model") raw.pop();
    const out = [];
    for (const item of raw) {
      const prev = out[out.length - 1];
      if (prev && prev.role === item.role) prev.parts.push(...item.parts);
      else out.push(item);
    }
    return out;
  }

  // Live SSE streaming for instant first-sentence voice playback
  async function callStream(model, apiKey, sysPrompt, history, onChunk, extSignal) {
    const cleanModel = String(model).replace(/^models\//, "").trim();
    const cleanKey = String(apiKey).replace(/\s+/g, "");
    const contents = sanitizeContents(history);
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(cleanModel) + ":streamGenerateContent?alt=sse&key=" + encodeURIComponent(cleanKey);

    const res = await timedFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: sysPrompt }] }, contents })
    }, TIMEOUT_MS, extSignal);

    if (!res.ok) {
      const raw = await res.text();
      let data = {};
      try { data = JSON.parse(raw); } catch {}
      const msg = data?.error?.message || raw.replace(/<[^>]+>/g, " ").trim().slice(0, 100) || `HTTP ${res.status}`;
      const err = new Error(`[${cleanModel}] ${msg}`);
      err.status = res.status;
      throw err;
    }

    if (!res.body?.getReader) throw new Error("Streaming unsupported");
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let full = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() || "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const obj = JSON.parse(payload);
          const parts = obj?.candidates?.[0]?.content?.parts || [];
          const delta = parts
            .filter((p) => p && !p.thought && typeof p.text === "string")
            .map((p) => p.text)
            .join("");
          if (delta) {
            full += delta;
            onChunk?.(delta, full);
          }
        } catch {}
      }
    }
    return full.trim() || "Done.";
  }

  // Tool-enabled call (supports async tools like Weather, News, Currency, Crypto)
  async function callSingle(model, apiKey, sysPrompt, history, useTools, toolCtx, extSignal) {
    const cleanModel = String(model).replace(/^models\//, "").trim();
    const cleanKey = String(apiKey).replace(/\s+/g, "");
    const contents = sanitizeContents(history);

    const base = "https://generativelanguage.googleapis.com/v1beta/models/";
    const url = base + encodeURIComponent(cleanModel) + ":generateContent?key=" + encodeURIComponent(cleanKey);

    for (let step = 0; step < 4; step++) {
      const body = { systemInstruction: { parts: [{ text: sysPrompt }] }, contents };
      if (useTools && window.VENNELA.Tools?.declarations?.length) {
        body.tools = [{ functionDeclarations: window.VENNELA.Tools.declarations }];
      }

      const res = await timedFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      }, TIMEOUT_MS, extSignal);

      const raw = await res.text();
      let data = {};
      try { data = JSON.parse(raw); } catch {}

      if (!res.ok) {
        const msg = data?.error?.message || raw.replace(/<[^>]+>/g, " ").trim().slice(0, 100) || `HTTP ${res.status}`;
        const err = new Error(`[${cleanModel}] ${msg}`);
        err.status = res.status;
        throw err;
      }

      const parts = Array.isArray(data?.candidates?.[0]?.content?.parts) ? data.candidates[0].content.parts : [];
      const calls = parts.filter((p) => p && p.functionCall);

      if (calls.length && useTools) {
        contents.push({ role: "model", parts });
        const responses = await Promise.all(calls.map(async (p) => {
          const fc = p.functionCall;
          const out = await window.VENNELA.Tools.execute(fc.name, fc.args || {}, toolCtx);
          toolCtx.logTool(fc.name, out.ok ? "OK" : (out.error || "ERR"));
          return { functionResponse: { name: fc.name, response: out } };
        }));
        contents.push({ role: "user", parts: responses });
        continue;
      }

      const text = parts
        .filter((p) => p && !p.thought && typeof p.text === "string")
        .map((p) => p.text)
        .join("\n")
        .trim();

      return text || "Done.";
    }
    return "Done.";
  }

  async function discoverLive(apiKey, extSignal) {
    try {
      const cleanKey = String(apiKey).replace(/\s+/g, "");
      const res = await timedFetch(
        "https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(cleanKey),
        { method: "GET" },
        6000,
        extSignal
      );
      if (!res.ok) return [];
      const data = await res.json();
      return (data?.models || [])
        .filter((m) => (m?.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => String(m.name || "").replace(/^models\//, ""))
        .filter((n) => /^gemini-/i.test(n) && !/(image|tts|live|embedding|aqa|2\.5-flash$|2\.5-pro|2\.0-|1\.5-)/i.test(n))
        .slice(0, 4);
    } catch {
      return [];
    }
  }

  function buildFinalPrompt(state, summary) {
    let sysPrompt = window.VENNELA.Persona.buildSystemPrompt(state.memory, state.tasks, state.notes, summary) || "";
    const vmFacts = (typeof VennelaMemory !== "undefined" && VennelaMemory.getFacts) ? VennelaMemory.getFacts() : [];
    const seen = new Set();
    const allFacts = [];
    for (const raw of [...(Array.isArray(state.memory) ? state.memory : []), ...vmFacts]) {
      const clean = String(raw || "").trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) { seen.add(key); allFacts.push(clean); }
    }
    const sysLow = sysPrompt.toLowerCase();
    const extraFacts = allFacts.filter((f) => !sysLow.includes(f.toLowerCase()));
    if (extraFacts.length) {
      sysPrompt += `\n\nPermanent Memory (additional saved facts):\n${extraFacts.map((f, i) => `${i + 1}. ${f}`).join("\n")}`;
    }
    if (!/\[REMEMBER:/i.test(sysPrompt)) {
      sysPrompt += "\n\nMEMORY RULE: Whenever the user shares an important personal fact, preference, goal, or asks you to remember something, add [REMEMBER: short clear fact] at the very end of your reply. Only save genuinely useful long-term info, and never repeat facts already saved above.";
    }
    return sysPrompt;
  }

  async function ask({ apiKey, preferredModel, userText, history, summary, state, toolCtx, onStatus, onChunk, signal }) {
    const sysPrompt = buildFinalPrompt(state, summary);
    const useTools = Boolean(window.VENNELA.Tools?.needsTools?.(userText));
    const now = Date.now();
    const queue = Array.from(new Set([getLastModel(), preferredModel, ...DEFAULT_MODELS].filter(
      (m) => m && !dead.has(m) && (cooldown.get(m) || 0) <= now
    )));
    if (!queue.length) queue.push("gemini-3.5-flash-lite");

    let lastErr = "No models responded";

    const tryList = async (list) => {
      for (const m of list) {
        if (signal?.aborted) { const e = new Error("Aborted"); e.name = "AbortError"; throw e; }
        const t0 = performance.now();
        try {
          onStatus?.("thinking", `SYNCING // ${m.replace("gemini-", "").toUpperCase()}`);
          const text = (!useTools && onChunk)
            ? await callStream(m, apiKey, sysPrompt, history, onChunk, signal)
            : await callSingle(m, apiKey, sysPrompt, history, useTools, toolCtx, signal);
          cooldown.delete(m);
          return { text, model: m, ms: Math.round(performance.now() - t0), streamed: Boolean(!useTools && onChunk) };
        } catch (err) {
          if (err.name === "AbortError" && signal?.aborted) throw err;
          lastErr = err.message || String(err);
          const low = lastErr.toLowerCase();

          if (err.status === 401 || err.status === 403 || low.includes("api_key_invalid") || low.includes("api key not valid")) {
            const ke = new Error("API key is invalid or disabled");
            ke.isKey = true;
            throw ke;
          }
          if (useTools && err.status === 400 && /(tool|function|parameter|schema|signature)/i.test(low)) {
            try {
              const text = await callSingle(m, apiKey, sysPrompt, history, false, toolCtx, signal);
              return { text, model: m, ms: Math.round(performance.now() - t0), streamed: false };
            } catch {}
          }
          if (err.status === 404 || /(no longer available|not found|deprecated)/i.test(low)) dead.add(m);
          else cooldown.set(m, Date.now() + COOLDOWN_MS);
        }
      }
      return null;
    };

    let out = await tryList(queue);
    if (!out && !signal?.aborted) {
      onStatus?.("thinking", "DISCOVERING LIVE CORE...");
      const live = (await discoverLive(apiKey, signal)).filter((m) => !queue.includes(m) && !dead.has(m));
      if (live.length) out = await tryList(live);
    }

    if (out) {
      try { localStorage.setItem(LAST_MODEL_KEY, out.model); } catch {}
      return out;
    }
    throw new Error(lastErr);
  }

  return { DEFAULT_MODELS, ask, resetHealth, getLastModel };
})();
