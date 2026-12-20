// V.E.N.N.E.L.A Core Controller (v13 - Natural Everyday Tone + Crisp Focus & Fun Voice + Synced Streaming)
(() => {
  "use strict";

  const K = { API: "VENNELA_API_V6", EL: "VENNELA_EL_API_V6", MEM: "VENNELA_MEM_V6", TSK: "VENNELA_TSK_V6", NTS: "VENNELA_NTS_V6" };
  const MOODS = ["playful", "focus", "comfort"];
  const $ = (id) => document.getElementById(id);
  const loadArr = (k) => { try { const a = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
  const saveArr = (k, a) => { try { localStorage.setItem(k, JSON.stringify(a)); } catch {} };

  const S = {
    mode: "idle", proto: "NORMAL", muted: false, wake: false, busy: false, speaking: false, abort: null,
    ttsAbort: null, audio: null, audioSrc: null, audioNodes: [], audioUrl: null, syncCancel: null,
    history: [], summary: "", img: null, cam: null, rec: null, actx: null,
    model: "", ms: 0, bat: "N/A", timers: [],
    memory: loadArr(K.MEM), tasks: loadArr(K.TSK), notes: loadArr(K.NTS)
  };
  let resizeCore = () => {};

  const K_VMF = "vennela_long_term_facts", K_VMH = "vennela_chat_history", K_SUM = "VENNELA_SUM_V6";
  const dedupeFacts = (arr) => { const out = []; for (const f of arr) { const c = String(f || "").replace(/\s+/g, " ").trim(); if (c && !out.some((x) => x.toLowerCase() === c.toLowerCase())) out.push(c); } return out; };
  const syncFacts = () => { S.memory = dedupeFacts([...S.memory, ...loadArr(K_VMF)]); };
  const saveMem = () => { saveArr(K.MEM, S.memory); saveArr(K_VMF, S.memory); };
  const persistHistory = () => {
    const slim = S.history.map((h) => ({ role: h.role, parts: [{ text: h.parts.map((p) => p.text || "").join(" ").trim() || "[image]" }] })).slice(-20);
    saveArr(K_VMH, slim);
    try { localStorage.setItem(K_SUM, S.summary || ""); } catch {}
  };

  function fillModels(active) {
    const sel = $("modelSel");
    if (!sel) return;
    const list = Array.from(new Set([active, ...(window.VENNELA?.Brain?.DEFAULT_MODELS || ["gemini-3.5-flash-lite"])].filter(Boolean)));
    sel.textContent = "";
    list.forEach((m) => { const o = document.createElement("option"); o.value = m; o.textContent = m.replace("gemini-", ""); sel.appendChild(o); });
    sel.value = active && list.includes(active) ? active : list[0];
  }
  fillModels(window.VENNELA?.Brain?.getLastModel?.() || "gemini-3.5-flash-lite");

  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll(".tab-btn").forEach((x) => x.classList.toggle("on", x === b));
      $("view-hud")?.classList.toggle("on", b.dataset.tab === "hud");
      $("view-ops")?.classList.toggle("on", b.dataset.tab === "ops");
      if (b.dataset.tab === "hud") resizeCore();
    };
  });

  function beep(f = 620, d = 0.06, type = "sine") {
    if (S.muted) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!S.actx) S.actx = new AC();
      if (S.actx.state === "suspended") S.actx.resume();
      const o = S.actx.createOscillator(), g = S.actx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.035, S.actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, S.actx.currentTime + d);
      o.connect(g); g.connect(S.actx.destination); o.start(); o.stop(S.actx.currentTime + d);
    } catch {}
  }

  function setStatus(mode, label) {
    S.mode = mode;
    const map = {
      idle: S.model ? `ONLINE // ${S.model.replace("gemini-", "").toUpperCase()}${S.ms ? ` · ${S.ms}MS` : ""}` : "MATRIX ONLINE // STANDBY",
      listening: "AUDIO CAPTURE // LISTENING",
      thinking: "SYNAPTIC CORE // SYNCING",
      speaking: "VOCAL OUTPUT // SPEAKING"
    };
    if ($("coreStatus")) $("coreStatus").textContent = label || map[mode] || "MATRIX ACTIVE";
    if ($("micBtn")) {
      const activeMic = mode === "listening" && !S.listeningWake;
      $("micBtn").classList.toggle("rec", mode === "listening");
      $("micBtn").textContent = activeMic ? "DONE" : "MIC";
    }
  }

  function setMoodUI(m) {
    const up = String(m || "playful").toUpperCase();
    document.body.setAttribute("data-mood", up);
    if ($("moodBadge")) $("moodBadge").textContent = up;
  }

  function setProtocol(p) {
    const up = String(p || "").toUpperCase();
    S.proto = ["NORMAL", "STEALTH", "ALERT"].includes(up) ? up : "NORMAL";
    document.body.classList.remove("proto-stealth", "proto-alert");
    if (S.proto === "STEALTH") document.body.classList.add("proto-stealth");
    if (S.proto === "ALERT") { document.body.classList.add("proto-alert"); beep(240, 0.16, "sawtooth"); }
    if ($("protoBadge")) $("protoBadge").textContent = S.proto;
    return S.proto;
  }

  function renderSimple(id, cnt, arr, empty, onDel) {
    const el = $(id); if (!el) return;
    el.textContent = "";
    if ($(cnt)) $(cnt).textContent = arr.length;
    if (!arr.length) { const d = document.createElement("div"); d.className = "litem"; d.style.color = "var(--mut)"; d.textContent = empty; el.appendChild(d); return; }
    arr.forEach((txt, i) => {
      const r = document.createElement("div"); r.className = "litem";
      const s = document.createElement("span"); s.textContent = `${i + 1}. ${txt}`;
      const b = document.createElement("button"); b.className = "btn red"; b.textContent = "X"; b.onclick = () => onDel(i);
      r.append(s, b); el.appendChild(r);
    });
  }
  const renderMem = () => renderSimple("memList", "memCnt", S.memory, "No saved facts yet.", (i) => { S.memory.splice(i, 1); saveMem(); renderMem(); });
  const renderNotes = () => renderSimple("ntList", "ntCnt", S.notes, "No saved notes yet.", (i) => { S.notes.splice(i, 1); saveArr(K.NTS, S.notes); renderNotes(); });

  function renderTasks() {
    const el = $("taskList"); if (!el) return;
    el.textContent = "";
    if ($("taskCnt")) $("taskCnt").textContent = S.tasks.length;
    if (!S.tasks.length) { const d = document.createElement("div"); d.className = "litem"; d.style.color = "var(--mut)"; d.textContent = "No tasks yet."; el.appendChild(d); return; }
    S.tasks.forEach((t, i) => {
      const r = document.createElement("div"); r.className = "litem";
      const s = document.createElement("span"); s.style.cursor = "pointer";
      s.textContent = `${t.done ? "✓" : "○"} ${i + 1}. ${t.title}`;
      if (t.done) { s.style.textDecoration = "line-through"; s.style.color = "var(--mut)"; }
      s.onclick = () => { S.tasks[i].done = !S.tasks[i].done; saveArr(K.TSK, S.tasks); renderTasks(); };
      const b = document.createElement("button"); b.className = "btn red"; b.textContent = "X";
      b.onclick = () => { S.tasks.splice(i, 1); saveArr(K.TSK, S.tasks); renderTasks(); };
      r.append(s, b); el.appendChild(r);
    });
  }

  function renderTimers() {
    const el = $("tmList"); if (!el) return;
    el.textContent = "";
    if ($("tmCnt")) $("tmCnt").textContent = S.timers.length;
    if (!S.timers.length) { const d = document.createElement("div"); d.className = "litem"; d.style.color = "var(--mut)"; d.textContent = "No active timers."; el.appendChild(d); return; }
    const now = Date.now();
    S.timers.forEach((t) => {
      const rem = Math.max(0, Math.ceil((t.end - now) / 1000));
      const r = document.createElement("div"); r.className = "litem";
      const s = document.createElement("span"); s.textContent = t.lbl;
      const v = document.createElement("strong"); v.textContent = `${String(Math.floor(rem / 60)).padStart(2, "0")}:${String(rem % 60).padStart(2, "0")}`;
      r.append(s, v); el.appendChild(r);
    });
  }

  function logTool(name, info) {
    const box = $("tLog"); if (!box) return;
    if (box.firstChild?.textContent === "Awaiting tool calls...") box.textContent = "";
    const d = document.createElement("div"); d.className = "litem";
    d.textContent = `[${new Date().toLocaleTimeString([], { hour12: false })}] ${name}: ${info}`;
    box.prepend(d);
  }
  renderMem(); renderTasks(); renderNotes(); renderTimers();

  const toolCtx = {
    state: S, setMoodUI, setProtocol, logTool,
    saveMemory: () => { saveMem(); renderMem(); },
    saveTasks: () => { saveArr(K.TSK, S.tasks); renderTasks(); },
    saveNotes: () => { saveArr(K.NTS, S.notes); renderNotes(); },
    addTimer: (sec, lbl) => { S.timers.push({ end: Date.now() + sec * 1000, lbl }); renderTimers(); },
    openActionLink: (url, label, autoOpen = true) => {
      if (autoOpen) { try { window.open(url, "_blank", "noopener"); } catch {} }
      const feed = $("feed"); if (!feed) return;
      const card = document.createElement("div"); card.className = "entry";
      const a = document.createElement("a");
      a.href = url; a.target = "_blank"; a.rel = "noopener";
      a.className = "pill on"; a.style.display = "inline-block"; a.style.textDecoration = "none";
      a.textContent = label || "OPEN LINK";
      card.appendChild(a);
      feed.appendChild(card); feed.scrollTop = feed.scrollHeight;
    },
    getTelemetry: () => ({ time: new Date().toLocaleTimeString(), online: navigator.onLine, battery: S.bat, model: S.model || "standby", latencyMs: S.ms, mood: window.VENNELA?.Persona?.mood || "playful", protocol: S.proto, timers: S.timers.length, tasks: S.tasks.length, notes: S.notes.length, memories: S.memory.length })
  };

  setInterval(() => {
    if ($("tTime")) $("tTime").textContent = new Date().toLocaleTimeString([], { hour12: false });
    if ($("tNet")) $("tNet").textContent = navigator.onLine ? "ONLINE" : "OFFLINE";
    const now = Date.now(); let hit = false;
    S.timers = S.timers.filter((t) => {
      if (t.end <= now) { hit = true; beep(900, 0.2, "square"); appendMsg("VENNELA // TIMER", `Timer finished: ${t.lbl}.`); speak(`Timer complete, Naveen: ${t.lbl}`); return false; }
      return true;
    });
    if (S.timers.length || hit) renderTimers();
  }, 1000);
  navigator.getBattery?.().then((b) => { const u = () => { S.bat = `${Math.round(b.level * 100)}%${b.charging ? " CHG" : ""}`; if ($("tBat")) $("tBat").textContent = S.bat; }; u(); b.onlevelchange = u; b.onchargingchange = u; }).catch(() => {});

  const toRawSafe = (txt) => window.VENNELA?.Persona?.toRawText ? window.VENNELA.Persona.toRawText(txt) : String(txt || "").trim();

  function appendMsg(sender, raw, isUser = false, imgUrl = null) {
    const feed = $("feed"); if (!feed) return;
    const card = document.createElement("div");
    card.className = "entry" + (isUser ? " user" : "");
    const meta = document.createElement("div"); meta.className = "meta";
    meta.textContent = `${sender} // ${new Date().toLocaleTimeString([], { hour12: false })}`;
    card.appendChild(meta);
    const text = String(raw || "");
    const re = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
    let last = 0, m, hasCode = false;
    if (!isUser) {
      while ((m = re.exec(text)) !== null) {
        hasCode = true;
        if (m.index > last) { const t = toRawSafe(text.slice(last, m.index)); if (t) { const p = document.createElement("pre"); p.className = "raw"; p.textContent = t; card.appendChild(p); } }
        const lang = (m[1] || "code").toLowerCase(), code = m[2].trim();
        const box = document.createElement("div"); box.className = "cbox";
        const hd = document.createElement("div"); hd.className = "chd";
        const sp = document.createElement("span"); sp.textContent = lang.toUpperCase();
        const acts = document.createElement("div");
        if (lang === "html" || /<!doctype html|<html/i.test(code)) {
          const run = document.createElement("button"); run.className = "pill on"; run.textContent = "RUN";
          run.onclick = () => { const u = URL.createObjectURL(new Blob([code], { type: "text/html;charset=utf-8" })); window.open(u, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(u), 60000); };
          acts.appendChild(run);
        }
        const cp = document.createElement("button"); cp.className = "pill"; cp.textContent = "COPY"; cp.style.marginLeft = "4px";
        cp.onclick = () => { navigator.clipboard?.writeText(code).catch(() => {}); cp.textContent = "COPIED"; setTimeout(() => { cp.textContent = "COPY"; }, 1200); };
        acts.appendChild(cp); hd.append(sp, acts);
        const pre = document.createElement("pre"); pre.textContent = code;
        box.append(hd, pre); card.appendChild(box); last = re.lastIndex;
      }
    }
    if (last < text.length || !hasCode) {
      const tail = toRawSafe(hasCode ? text.slice(last) : text);
      if (tail) { const p = document.createElement("pre"); p.className = "raw"; p.textContent = tail; card.appendChild(p); }
    }
    if (imgUrl) { const im = document.createElement("img"); im.className = "mimg"; im.src = imgUrl; card.appendChild(im); }
    feed.appendChild(card); feed.scrollTop = feed.scrollHeight;
  }

  // ---- Dual Voice Engine (ElevenLabs + Gemini TTS + Instant On-Device Fallback) ----
  const K_VENGINE = "VENNELA_VOICE_ENGINE_V1";
  const K_ELVOICE = "VENNELA_EL_VOICE_V1";
  const K_ELCUSTOM = "VENNELA_EL_CUSTOM_VOICE_V1";
  const getVoiceEngine = () => { try { return localStorage.getItem(K_VENGINE) || "auto"; } catch { return "auto"; } };
  const K_SYSVOICE = "VENNELA_SYSTEM_VOICE_NAME";

  const EMO_TUNE = {
    focus:   { enRate: 1.02, teRate: 0.96, pitch: 1.00 },
    happy:   { enRate: 1.04, teRate: 0.97, pitch: 1.03 },
    loving:  { enRate: 0.97, teRate: 0.92, pitch: 1.00 },
    caring:  { enRate: 0.96, teRate: 0.91, pitch: 0.99 },
    playful: { enRate: 1.04, teRate: 0.97, pitch: 1.03 },
    serious: { enRate: 1.00, teRate: 0.95, pitch: 0.98 },
    soft:    { enRate: 0.94, teRate: 0.90, pitch: 0.98 }
  };

  const EMO_SET = { focus: 1, happy: 1, loving: 1, caring: 1, playful: 1, serious: 1, soft: 1 };
  const MOOD_EMO = { playful: "playful", comfort: "caring", focus: "focus" };
  function emotionOf(raw) {
    const mood = window.VENNELA?.Persona?.mood || "playful";
    if (mood === "focus") return "focus"; // Never allow romantic/breathy tone in Focus mode
    const m = /\[EMO:\s*([a-z]+)\s*\]/i.exec(String(raw || ""));
    let e = m ? m[1].toLowerCase() : "";
    if (!EMO_SET[e]) e = MOOD_EMO[mood] || "happy";
    if (mood === "playful" && (e === "loving" || e === "soft")) return "playful"; // Keep Fun mode bright & upbeat
    return e;
  }

  const sharedAudio = new Audio();
  sharedAudio.preload = "auto";

  function stopSpeaking() {
    speakBrowser._seq = (speakBrowser._seq || 0) + 1;
    try { S.ttsAbort?.abort(); } catch {}
    S.ttsAbort = null;
    if (S.syncCancel) { const fn = S.syncCancel; S.syncCancel = null; try { fn(); } catch {} }
    if (S.audio) { try { S.audio.onended = null; S.audio.onerror = null; S.audio.pause(); } catch {} S.audio = null; }
    if (S.audioSrc) { try { S.audioSrc.onended = null; S.audioSrc.stop(); } catch {} S.audioSrc = null; }
    if (Array.isArray(S.audioNodes) && S.audioNodes.length) {
      for (const n of S.audioNodes) { try { n.onended = null; n.stop(); } catch {} }
      S.audioNodes = [];
    }
    if (S.audioUrl) { URL.revokeObjectURL(S.audioUrl); S.audioUrl = null; }
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    S.speaking = false;
    if (S.mode === "speaking") setStatus("idle");
  }

  function afterSpeak() {
    S.speaking = false;
    if (S.mode === "speaking") setStatus("idle");
    if (S.wake && !S.busy && !S.muted) {
      setTimeout(() => S.wake && !S.busy && !S.speaking && !speechSynthesis?.speaking && listen(true), 350);
    }
  }

  function populateVoicePicker() {
    const sel = $("sysVoiceSel");
    if (!sel || !("speechSynthesis" in window)) return;
    const voices = speechSynthesis.getVoices();
    if (!voices.length) return;
    const saved = localStorage.getItem(K_SYSVOICE) || "";
    sel.innerHTML = '<option value="">Auto (best Indian English + Telugu)</option>' +
      voices.map(v => `<option value="${v.name}"${v.name === saved ? " selected" : ""}>${v.name} (${v.lang})</option>`).join("");
  }
  if ("speechSynthesis" in window) {
    speechSynthesis.onvoiceschanged = populateVoicePicker;
    populateVoicePicker();
  }
  if ($("sysVoiceSel")) {
    $("sysVoiceSel").onchange = (e) => {
      try { localStorage.setItem(K_SYSVOICE, e.target.value); } catch {}
      if (e.target.value) speakBrowser("This is how I sound now, Naveen.", "playful");
    };
  }

  function selectVoiceFor(text) {
    const voices = speechSynthesis.getVoices();
    const isTelugu = /[\u0C00-\u0C7F]/.test(text);
    const targetLang = isTelugu ? "te-IN" : "en-IN";
    const langPrefix = isTelugu ? "te" : "en-IN";
    const savedName = (() => { try { return localStorage.getItem(K_SYSVOICE) || ""; } catch { return ""; } })();
    const savedVoice = savedName ? voices.find(v => v.name === savedName) : null;
    const chosen = savedVoice && (
      (isTelugu && savedVoice.lang.toLowerCase().startsWith("te")) ||
      (!isTelugu && !savedVoice.lang.toLowerCase().startsWith("te"))
    ) ? savedVoice : null;

    const localVoices = voices.filter(v => v.localService);
    const pick = (list) =>
      list.find(v => v.lang === targetLang && /Female|Neerja|Shruti|Google/i.test(v.name)) ||
      list.find(v => v.lang === targetLang) ||
      list.find(v => v.lang.startsWith(langPrefix));

    const voice = chosen || pick(localVoices) || pick(voices) || localVoices.find(v => v.lang.startsWith("en")) || voices.find(v => v.lang.startsWith("en"));
    return { voice, isTelugu, lang: chosen ? chosen.lang : targetLang };
  }

  function speakBrowser(clean, emo = "playful") {
    if (S.muted || !("speechSynthesis" in window)) { afterSpeak(); return; }
    const seq = (speakBrowser._seq = (speakBrowser._seq || 0) + 1);
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();

    const cleanText = String(clean || "").replace(/[*_#`~]/g, "").trim();
    if (!cleanText) { afterSpeak(); return; }

    const { voice, isTelugu, lang } = selectVoiceFor(cleanText);
    const cfg = EMO_TUNE[emo] || EMO_TUNE.playful;
    const chunks = cleanText.replace(/([.!?।])\s+/g, "$1\n").split("\n").map(s => s.trim()).filter(Boolean);
    if (!chunks.length) { afterSpeak(); return; }

    S.speaking = true;
    setStatus("speaking");
    const finish = () => { if (speakBrowser._seq === seq) afterSpeak(); };

    chunks.forEach((part, idx) => {
      const u = new SpeechSynthesisUtterance(part);
      if (voice) u.voice = voice;
      u.lang = lang;
      u.rate = isTelugu ? cfg.teRate : cfg.enRate;
      u.pitch = cfg.pitch;
      if (idx === chunks.length - 1) { u.onend = finish; u.onerror = finish; }
      speechSynthesis.speak(u);
    });
  }

  // ---- Gemini TTS (Fast Streaming 3.8 Flash-Lite -> 3.8 Flash -> 2.5 Flash TTS) ----
  const GEMINI_TTS_MODELS = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts", "gemini-2.5-flash-preview-tts"];
  const K_GEMVOICE = "VENNELA_GEMINI_VOICE_V2";
  const getGeminiVoice = () => {
    try { return localStorage.getItem(K_GEMVOICE) || "Leda"; } catch { return "Leda"; }
  };
  if ($("geminiVoiceSel")) {
    $("geminiVoiceSel").value = getGeminiVoice();
    $("geminiVoiceSel").onchange = (e) => {
      try { localStorage.setItem(K_GEMVOICE, e.target.value); } catch {}
      speak("[EMO: playful] Hey Naveen! How does this voice sound now? Much more natural, right?");
    };
  }

  const EMO_STYLE = {
    focus:   "clear, articulate, confident young female study partner speaking at a crisp, steady everyday pace, energetic and professional, normal conversational volume with zero whisper or breathiness",
    happy:   "bright, cheerful, enthusiastic young woman chatting naturally with a friend, lively upbeat energy and clear everyday voice",
    loving:  "warm, friendly, sincerely affectionate young woman speaking in a clear, natural everyday tone, kind and genuine without whispering or breathiness",
    caring:  "warm, supportive, genuinely caring friend speaking clearly and reassuringly at a comfortable everyday pace",
    playful: "fun, witty, upbeat young woman joking and laughing naturally with a best friend, lively energetic tone, bright and playful without any hushed or flirty breathiness",
    serious: "clear, direct, expressive young woman giving firm friendly advice with confident emphasis and steady natural speed",
    soft:    "calm, gentle, sincere young woman speaking kindly and clearly to comfort a friend, steady and warm without whispering"
  };

  function pcmToWav(b64, rate) {
    const bin = atob(b64), len = bin.length;
    const buf = new ArrayBuffer(44 + len), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); v.setUint32(4, 36 + len, true); w(8, "WAVE"); w(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, "data"); v.setUint32(40, len, true);
    const u8 = new Uint8Array(buf, 44);
    for (let i = 0; i < len; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([buf], { type: "audio/wav" });
  }

  function audioFromInlineData(b64, mimeType) {
    const mime = String(mimeType || "").toLowerCase();
    const bin = atob(b64);
    const isContainer = bin.startsWith("RIFF") || bin.startsWith("ID3") || bin.startsWith("OggS") ||
      mime.includes("wav") || mime.includes("mpeg") || mime.includes("mp3") || mime.includes("ogg");
    if (isContainer) {
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return new Blob([u8], { type: mime && !mime.includes("l16") && !mime.includes("pcm") ? mime : "audio/wav" });
    }
    const rate = Number(/rate=(\d+)/.exec(mimeType || "")?.[1]) || 24000;
    return pcmToWav(b64, rate);
  }

  function formatForGemini38(text) {
    return String(text || "")
      .replace(/\.\.\./g, " <short pause> ")
      .replace(/\b(?:haha|hehe|hahaha)\b/gi, "<chuckle>")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function buildGeminiTtsPayloads(model, text, emo, voiceName) {
    const style = EMO_STYLE[emo] || EMO_STYLE[MOOD_EMO[window.VENNELA?.Persona?.mood] || "happy"] || EMO_STYLE.happy;
    const isLegacy25 = /^gemini-2\.5-/i.test(model);
    if (isLegacy25) {
      const lang = /[\u0C00-\u0C7F]/.test(text) ? " in natural conversational Telugu" : "";
      return [{
        contents: [{ parts: [{ text: `Speak${lang} as a ${style}: ${text}` }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
        }
      }];
    }
    const spokenText = formatForGemini38(text);
    return [
      {
        contents: [{ role: "user", parts: [{ text: spokenText, speechMetadata: { style } }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
        }
      },
      {
        contents: [{ role: "user", parts: [{ text: spokenText }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
        }
      }
    ];
  }

  async function ttsGemini(text, emo, ctrl) {
    const key = ($("apiKey")?.value || "").replace(/\s+/g, "");
    if (!key) { logTool("GEMINI TTS", "No API key — using fallback"); return null; }
    if (Date.now() < (S.geminiOffUntil || 0)) { logTool("GEMINI TTS", "Rate-limit cooldown active"); return null; }

    const voiceName = getGeminiVoice();
    const models = S.gemWorkingTtsModel
      ? [S.gemWorkingTtsModel, ...GEMINI_TTS_MODELS.filter((m) => m !== S.gemWorkingTtsModel)]
      : GEMINI_TTS_MODELS;

    for (const model of models) {
      if (ctrl.signal.aborted) return null;
      const tag = /^gemini-2\.5-/i.test(model) ? "GEMINI" : "GEMINI 3.8";
      setStatus("speaking", `${tag} // ${voiceName.toUpperCase()}`);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
      const payloads = buildGeminiTtsPayloads(model, text, emo, voiceName);

      for (let pIdx = 0; pIdx < payloads.length; pIdx++) {
        try {
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payloads[pIdx]),
            signal: ctrl.signal
          });
          if (res.ok) {
            const data = await res.json();
            const part = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
            if (part?.inlineData?.data) {
              S.gemWorkingTtsModel = model;
              return {
                blob: audioFromInlineData(part.inlineData.data, part.inlineData.mimeType),
                label: `${tag} (${voiceName.toUpperCase()})`
              };
            }
            logTool("GEMINI TTS", `${model}: empty audio`);
            break;
          }
          let msg = `HTTP ${res.status}`;
          try { const e = await res.json(); if (e?.error?.message) msg += `: ${e.error.message.slice(0, 75)}`; } catch {}
          if (res.status === 400 && pIdx === 0 && payloads.length > 1) continue;
          logTool("GEMINI TTS", `${model} (${msg})`);
          if (res.status === 401 || res.status === 403) return null;
          break;
        } catch (e) {
          if (e.name === "AbortError") throw e;
          logTool("GEMINI TTS", `${e.message || "Network error"} — fallback`);
          return null;
        }
      }
    }
    S.geminiOffUntil = Date.now() + 45 * 1000;
    return null;
  }

  function decodeBase64Bytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function ensureAudioCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!S.actx) S.actx = new AC();
    if (S.actx.state === "suspended") await S.actx.resume().catch(() => {});
    return S.actx.state === "running" ? S.actx : null;
  }

  // True low-latency SSE streaming PCM synthesis for Gemini 3.8 TTS (skips legacy 2.5 which is unary)
  async function streamGeminiPCM(text, emo, ctrl, onPcmChunk) {
    const key = ($("apiKey")?.value || "").replace(/\s+/g, "");
    if (!key) { logTool("GEMINI TTS", "No API key — using fallback"); return null; }
    if (Date.now() < (S.geminiOffUntil || 0)) return null;
    if (S.gemStreamUnsupported) return null;

    const voiceName = getGeminiVoice();
    const streamModels = GEMINI_TTS_MODELS.filter((m) => !/^gemini-2\.5-/i.test(m));
    const models = S.gemWorkingTtsModel && !/^gemini-2\.5-/i.test(S.gemWorkingTtsModel)
      ? [S.gemWorkingTtsModel, ...streamModels.filter((m) => m !== S.gemWorkingTtsModel)]
      : streamModels;

    for (const model of models) {
      if (ctrl.signal.aborted) return null;
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
      const payloads = buildGeminiTtsPayloads(model, text, emo, voiceName);

      for (let pIdx = 0; pIdx < payloads.length; pIdx++) {
        try {
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payloads[pIdx]),
            signal: ctrl.signal
          });
          if (!res.ok) {
            let msg = `HTTP ${res.status}`;
            try { const e = await res.json(); if (e?.error?.message) msg += `: ${e.error.message.slice(0, 75)}`; } catch {}
            if (res.status === 400 && pIdx === 0 && payloads.length > 1) continue;
            logTool("GEMINI STREAM", `${model} (${msg})`);
            if (res.status === 401 || res.status === 403) return null;
            break;
          }
          if (!res.body?.getReader) return null;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = "", gotAny = false, firstChunk = true, carry = null;
          const label = `GEMINI 3.8 (${voiceName.toUpperCase()})`;

          const pushInline = (inline) => {
            if (!inline?.data) return;
            const rate = Number(/rate=(\d+)/.exec(inline.mimeType || "")?.[1]) || 24000;
            let bytes = decodeBase64Bytes(inline.data);
            if (firstChunk && bytes.length > 44 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70) {
              bytes = bytes.subarray(44);
            }
            firstChunk = false;
            if (carry !== null) {
              const merged = new Uint8Array(bytes.length + 1);
              merged[0] = carry;
              merged.set(bytes, 1);
              bytes = merged;
              carry = null;
            }
            if (bytes.length % 2 === 1) {
              carry = bytes[bytes.length - 1];
              bytes = bytes.subarray(0, bytes.length - 1);
            }
            if (bytes.length < 2) return;
            const samples = bytes.length / 2;
            const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
            const f32 = new Float32Array(samples);
            for (let i = 0; i < samples; i++) f32[i] = dv.getInt16(i * 2, true) / 32768;
            gotAny = true;
            onPcmChunk(f32, rate, label);
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (ctrl.signal.aborted) { try { reader.cancel(); } catch {} return null; }
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split("\n");
            buf = lines.pop() || "";
            for (const line of lines) {
              const tr = line.trim();
              if (!tr.startsWith("data:")) continue;
              const payload = tr.slice(5).trim();
              if (!payload || payload === "[DONE]") continue;
              try {
                const obj = JSON.parse(payload);
                const parts = obj?.candidates?.[0]?.content?.parts || [];
                for (const p of parts) {
                  if (p?.inlineData?.data) pushInline(p.inlineData);
                }
              } catch {}
            }
          }
          if (gotAny) {
            S.gemWorkingTtsModel = model;
            return { ok: true, label };
          }
          logTool("GEMINI STREAM", `${model}: empty stream`);
          break;
        } catch (e) {
          if (e.name === "AbortError") throw e;
          logTool("GEMINI STREAM", `${e.message || "Network error"}`);
          return null;
        }
      }
    }
    S.gemStreamUnsupported = true;
    return null;
  }

  // ---- ElevenLabs TTS (v4 Turbo / v3 / Multilingual v2 with Infinity Voices) ----
  const EL_MODELS = ["eleven_v4_turbo", "eleven_v3", "eleven_multilingual_v2"];
  const EL_EMO = {
    focus:   { stability: 0.68, style: 0.20 },
    happy:   { stability: 0.55, style: 0.35 },
    loving:  { stability: 0.58, style: 0.28 },
    caring:  { stability: 0.60, style: 0.25 },
    playful: { stability: 0.52, style: 0.38 },
    serious: { stability: 0.65, style: 0.25 },
    soft:    { stability: 0.60, style: 0.22 }
  };

  function getElevenVoiceId() {
    const sel = (() => { try { return localStorage.getItem(K_ELVOICE) || "g7LVvkPWALzPxOQbF6OE"; } catch { return "g7LVvkPWALzPxOQbF6OE"; } })();
    if (sel === "custom") {
      const c = ($("elCustomVoice")?.value || localStorage.getItem(K_ELCUSTOM) || "").trim();
      return c || "g7LVvkPWALzPxOQbF6OE";
    }
    return sel;
  }

  function syncElevenUI() {
    const sel = $("elVoiceSel"), inp = $("elCustomVoice"), eng = $("voiceEngineSel");
    if (eng) eng.value = getVoiceEngine();
    if (sel) {
      try { sel.value = localStorage.getItem(K_ELVOICE) || "g7LVvkPWALzPxOQbF6OE"; } catch {}
      if (inp) {
        try { if (!inp.value) inp.value = localStorage.getItem(K_ELCUSTOM) || ""; } catch {}
        inp.style.display = sel.value === "custom" ? "block" : "none";
      }
    }
  }
  syncElevenUI();

  if ($("voiceEngineSel")) {
    $("voiceEngineSel").onchange = (e) => {
      try { localStorage.setItem(K_VENGINE, e.target.value); } catch {}
      S.elOffUntil = 0; S.geminiOffUntil = 0;
      syncKey();
    };
  }
  if ($("elVoiceSel")) {
    $("elVoiceSel").onchange = (e) => {
      try { localStorage.setItem(K_ELVOICE, e.target.value); } catch {}
      syncElevenUI();
      if (e.target.value !== "custom" && ($("elKey")?.value || "").trim().length > 10) {
        speak("[EMO: playful] Hey Naveen... how does my ElevenLabs voice sound now?");
      }
    };
  }
  if ($("elCustomVoice")) {
    $("elCustomVoice").oninput = (e) => {
      try { localStorage.setItem(K_ELCUSTOM, e.target.value.trim()); } catch {}
    };
  }

  async function ttsEleven(text, emo, ctrl) {
    const key = ($("elKey")?.value || "").replace(/\s+/g, "");
    if (!key) return null;
    if (Date.now() < (S.elOffUntil || 0)) { logTool("ELEVENLABS", "Cooldown active — using Gemini"); return null; }

    const voiceId = getElevenVoiceId();
    const tune = EL_EMO[emo] || EL_EMO.happy;
    const models = S.elWorkingModel ? [S.elWorkingModel, ...EL_MODELS.filter((m) => m !== S.elWorkingModel)] : EL_MODELS;

    for (const model_id of models) {
      if (ctrl.signal.aborted) return null;
      setStatus("speaking", `ELEVEN // ${model_id.replace("eleven_", "").toUpperCase()}`);
      const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`;
      const isV2 = model_id === "eleven_multilingual_v2";
      const payloads = [
        isV2
          ? { text, model_id, voice_settings: { stability: tune.stability, similarity_boost: 0.78, style: tune.style, use_speaker_boost: true } }
          : { text, model_id, voice_settings: { stability: 0.5, similarity_boost: 0.78 } },
        { text, model_id }
      ];

      for (let pIdx = 0; pIdx < payloads.length; pIdx++) {
        try {
          const res = await fetch(url, {
            method: "POST",
            headers: {
              "xi-api-key": key,
              "Content-Type": "application/json",
              "Accept": "audio/mpeg"
            },
            body: JSON.stringify(payloads[pIdx]),
            signal: ctrl.signal
          });
          if (res.ok) {
            const blob = await res.blob();
            if (blob && blob.size > 200) {
              S.elWorkingModel = model_id;
              return { blob, label: `ELEVENLABS (${model_id.replace("eleven_", "").toUpperCase()})` };
            }
          }
          let detail = `HTTP ${res.status}`;
          try {
            const j = await res.json();
            const m = j?.detail?.message || (typeof j?.detail === "string" ? j.detail : "") || j?.message;
            if (m) detail += `: ${String(m).slice(0, 75)}`;
          } catch {}

          // Auth / Quota / Rate Limit -> stop trying ElevenLabs for 3 minutes and fall back to Gemini
          if (res.status === 401 || res.status === 402 || res.status === 429) {
            logTool("ELEVENLABS", `${detail} — switching to Gemini`);
            S.elOffUntil = Date.now() + 3 * 60 * 1000;
            return null;
          }
          // Parameter mismatch on first payload -> retry same model with minimal payload
          if ((res.status === 400 || res.status === 422) && pIdx === 0) continue;
          // Model unsupported or voice error -> try next model
          logTool("ELEVENLABS", `${model_id} (${detail})`);
          break;
        } catch (e) {
          if (e.name === "AbortError") throw e;
          logTool("ELEVENLABS", `${e.message || "Network error"} — switching to Gemini`);
          return null;
        }
      }
    }
    return null;
  }

  function startWordSync(syncTarget, getClock) {
    if (!syncTarget?.el || !syncTarget?.text) return () => {};
    const words = syncTarget.text.split(/(\s+)/);
    const wordIdx = [];
    for (let i = 0; i < words.length; i++) {
      if (words[i].trim()) wordIdx.push(i);
    }
    if (!wordIdx.length) { syncTarget.el.textContent = syncTarget.text; return () => {}; }
    let stopped = false, rafId = 0;
    const finishAll = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(rafId);
      if (syncTarget.el) syncTarget.el.textContent = syncTarget.text;
      if ($("feed")) $("feed").scrollTop = $("feed").scrollHeight;
      if (S.syncCancel === finishAll) S.syncCancel = null;
    };
    S.syncCancel = finishAll;
    const tick = () => {
      if (stopped) return;
      const { elapsed, total } = getClock();
      if (total > 0 && elapsed >= 0) {
        const frac = Math.min(1, elapsed / total);
        const count = Math.max(1, Math.ceil(frac * wordIdx.length));
        const endToken = wordIdx[Math.min(count - 1, wordIdx.length - 1)] + 1;
        syncTarget.el.textContent = words.slice(0, endToken).join("");
        if ($("feed")) $("feed").scrollTop = $("feed").scrollHeight;
        if (frac >= 1) { finishAll(); return; }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return finishAll;
  }

  async function playAudioBlob(blob, label, ctrl, syncTarget = null) {
    // Try Web Audio API first if unlocked (never blocked by delayed mobile Chrome gesture timers)
    try {
      const actx = await ensureAudioCtx();
      if (actx) {
        const arr = await blob.arrayBuffer();
        if (ctrl.signal.aborted || S.muted) return true;
        const decoded = await actx.decodeAudioData(arr);
        if (ctrl.signal.aborted || S.muted) return true;
        const src = actx.createBufferSource();
        src.buffer = decoded;
        src.connect(actx.destination);
        S.audioSrc = src;
        setStatus("speaking", "VOCAL OUTPUT // " + label);
        const startT = actx.currentTime;
        const endSync = startWordSync(syncTarget, () => ({ elapsed: actx.currentTime - startT, total: decoded.duration }));
        src.onended = () => {
          endSync();
          if (S.audioSrc === src) S.audioSrc = null;
          afterSpeak();
        };
        src.start(0);
        return true;
      }
    } catch {}

    // Fallback to persistent unlocked HTML5 Audio element
    const url = URL.createObjectURL(blob);
    S.audioUrl = url;
    S.audio = sharedAudio;
    setStatus("speaking", "VOCAL OUTPUT // " + label);
    const endSync = startWordSync(syncTarget, () => ({
      elapsed: sharedAudio.currentTime || 0,
      total: Number.isFinite(sharedAudio.duration) && sharedAudio.duration > 0 ? sharedAudio.duration : Math.max(1, (syncTarget?.text?.length || 20) * 0.068)
    }));
    const finish = () => {
      endSync();
      if (S.audio === sharedAudio) S.audio = null;
      if (S.audioUrl === url) { URL.revokeObjectURL(url); S.audioUrl = null; }
      afterSpeak();
    };
    sharedAudio.onended = finish;
    sharedAudio.onerror = finish;
    sharedAudio.src = url;
    await sharedAudio.play();
    return true;
  }

  async function speak(raw, syncTarget = null) {
    if (S.muted) { if (syncTarget?.el) syncTarget.el.textContent = syncTarget.text; return; }
    const emo = emotionOf(raw);
    const clean = toRawSafe(String(raw || "").replace(/```[\s\S]*?```/g, " Code is ready on your screen. ")).slice(0, 900).trim();
    if (!clean) { if (syncTarget?.el) syncTarget.el.textContent = syncTarget.text || ""; return; }
    abortListening();
    stopSpeaking();

    const revealFull = () => { if (syncTarget?.el) syncTarget.el.textContent = syncTarget.text; };
    const engine = getVoiceEngine();
    if (engine === "device") { revealFull(); speakBrowser(clean, emo); return; }

    const ctrl = new AbortController();
    S.ttsAbort = ctrl; S.speaking = true;
    try {
      let out = null;
      const hasEl = ($("elKey")?.value || "").trim().length > 10;

      // 1. Try ElevenLabs first if engine is "auto" (and key present) or "eleven"
      if ((engine === "auto" && hasEl) || engine === "eleven") {
        out = await ttsEleven(clean, emo, ctrl);
        if (ctrl.signal.aborted || S.muted) { revealFull(); return; }
      }

      // 2. Try low-latency streaming Gemini 3.8 TTS first if Web Audio is ready
      if (!out && (engine === "auto" || engine === "gemini")) {
        const actx = await ensureAudioCtx();
        if (actx) {
          let nextT = 0, startT = 0, totalDur = 0, lastNode = null, streamDone = false;
          const endSync = syncTarget ? startWordSync(syncTarget, () => {
            if (!startT) return { elapsed: -1, total: 1 };
            const est = streamDone ? totalDur : Math.max(totalDur, (syncTarget.text.length || 20) * 0.068);
            return { elapsed: actx.currentTime - startT, total: est };
          }) : () => {};

          const st = await streamGeminiPCM(clean, emo, ctrl, (f32, rate, label) => {
            if (ctrl.signal.aborted || S.muted) return;
            const buf = actx.createBuffer(1, f32.length, rate);
            buf.getChannelData(0).set(f32);
            const node = actx.createBufferSource();
            node.buffer = buf;
            node.connect(actx.destination);
            const at = nextT ? Math.max(actx.currentTime + 0.02, nextT) : (actx.currentTime + 0.12);
            if (!startT) { startT = at; setStatus("speaking", "VOCAL OUTPUT // " + label); }
            node.start(at);
            nextT = at + buf.duration;
            totalDur += buf.duration;
            S.audioNodes.push(node);
            lastNode = node;
            node.onended = () => {
              S.audioNodes = S.audioNodes.filter((n) => n !== node);
              if (streamDone && node === lastNode) { endSync(); afterSpeak(); }
            };
          });
          if (ctrl.signal.aborted || S.muted) { endSync(); return; }
          if (st?.ok) {
            streamDone = true;
            if (!S.audioNodes.length) { endSync(); afterSpeak(); }
            return;
          }
          endSync();
        }
        // Fallback to unary Gemini WAV if streaming or AudioContext wasn't available
        out = await ttsGemini(clean, emo, ctrl);
        if (ctrl.signal.aborted || S.muted) { revealFull(); return; }
      }

      // 3. Final safety fallback: instant on-device voice
      if (!out) { revealFull(); return speakBrowser(clean, emo); }
      await playAudioBlob(out.blob, out.label, ctrl, syncTarget);
    } catch (err) {
      revealFull();
      if (err.name === "AbortError") return;
      logTool("AUDIO PLAY", `${err.name || "Error"}: ${(err.message || "").slice(0, 60)} — fallback`);
      speakBrowser(clean, emo);
    } finally {
      if (S.ttsAbort === ctrl) S.ttsAbort = null;
    }
  }

  function syncKey() {
    const k = ($("apiKey")?.value || "").trim(), ok = k.length > 10;
    const el = ($("elKey")?.value || "").trim(), elOk = el.length > 10;
    if ($("keyBtn")) {
      $("keyBtn").textContent = ok ? (elOk ? "KEYS: DUAL" : "KEY: ARMED") : "KEY: UNSET";
      $("keyBtn").classList.toggle("on", ok);
    }
    if ($("keyMsg")) {
      $("keyMsg").textContent = ok
        ? (elOk ? "Gemini + ElevenLabs saved locally" : "Gemini saved locally (add ElevenLabs anytime)")
        : "Paste your Gemini key to activate";
    }
    if (ok) { try { localStorage.setItem(K.API, k); } catch {} window.VENNELA?.Brain?.resetHealth?.(); }
    try {
      if (elOk) { localStorage.setItem(K.EL, el); S.elOffUntil = 0; }
      else localStorage.removeItem(K.EL);
    } catch {}
  }
  try {
    const saved = localStorage.getItem(K.API) || localStorage.getItem("VENNELA_GEMINI_API_KEY") || "";
    if (saved && $("apiKey")) $("apiKey").value = saved; else $("keyDrawer")?.classList.add("open");
    const savedEl = localStorage.getItem(K.EL) || localStorage.getItem("VENNELA_ELEVEN_KEY") || localStorage.getItem("elevenlabs_api_key") || "";
    if (savedEl && $("elKey")) $("elKey").value = savedEl;
  } catch {}
  syncKey();

  const setAtt = (mime, data, url, lbl) => { S.img = { mime, data, url }; if ($("attLbl")) $("attLbl").textContent = `OPTICAL: ${lbl}`; if ($("attBar")) $("attBar").style.display = "flex"; };
  const clearAtt = () => { S.img = null; if ($("attBar")) $("attBar").style.display = "none"; if ($("imgInp")) $("imgInp").value = ""; };
  if ($("imgBtn")) $("imgBtn").onclick = () => $("imgInp")?.click();
  if ($("rmAtt")) $("rmAtt").onclick = clearAtt;
  if ($("imgInp")) $("imgInp").onchange = () => {
    const f = $("imgInp").files?.[0]; if (!f || !f.type.startsWith("image/")) return;
    const r = new FileReader(); r.onload = () => setAtt(f.type, String(r.result).split(",")[1], String(r.result), f.name); r.readAsDataURL(f);
  };
  const closeCam = () => { S.cam?.getTracks().forEach((t) => t.stop()); S.cam = null; if ($("camVid")) $("camVid").srcObject = null; $("camMod")?.classList.remove("open"); };
  if ($("camBtn")) $("camBtn").onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return appendMsg("VENNELA", "Camera requires Chrome on localhost or HTTPS.");
    try { S.cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } }); $("camVid").srcObject = S.cam; $("camMod").classList.add("open"); }
    catch (e) { appendMsg("VENNELA", `Camera denied: ${e.message}`); }
  };
  if ($("camCls")) $("camCls").onclick = closeCam;
  if ($("camCap")) $("camCap").onclick = () => {
    const cv = document.createElement("canvas"); cv.width = $("camVid").videoWidth || 640; cv.height = $("camVid").videoHeight || 480;
    cv.getContext("2d").drawImage($("camVid"), 0, 0, cv.width, cv.height);
    const u = cv.toDataURL("image/jpeg", 0.85); setAtt("image/jpeg", u.split(",")[1], u, "Camera Frame"); closeCam(); beep(980, 0.06);
  };

  // Strictly prefix-monotonic sentence segmenter (merges short lead-ins like "Hey..." with the next sentence)
  function splitSpokenSegments(cleaned, includeIncomplete = false) {
    const rawParts = String(cleaned || "").replace(/([.!?।])\s+/g, "$1\n").split("\n").map((s) => s.trim()).filter(Boolean);
    const completeCount = includeIncomplete ? rawParts.length : Math.max(0, rawParts.length - 1);
    const segs = [];
    let carry = "";
    for (let i = 0; i < completeCount; i++) {
      const piece = (carry ? carry + " " : "") + rawParts[i];
      if (piece.length < 36) { carry = piece; continue; }
      segs.push(piece);
      carry = "";
    }
    if (carry && includeIncomplete) segs.push(carry);
    return segs;
  }

  function createStreamSpeaker(getLivePre) {
    const engine = getVoiceEngine();
    const hasEl = ($("elKey")?.value || "").trim().length > 10;
    const useDevice = !S.muted && engine === "device" && ("speechSynthesis" in window);
    const useGeminiStream = !S.muted && (engine === "gemini" || (engine === "auto" && !hasEl));
    const syncVoiceText = !S.muted && engine !== "device";

    let emo = null, codeSeen = false;

    // ---- Path A: Instant On-Device Sentence Streamer ----
    let devSpoken = 0, devSeq = 0, devStarted = false, devActive = false;
    const queueDevice = (part, isFinal = false) => {
      const cleanPart = String(part || "").replace(/[*_#`~]/g, "").trim();
      if (!cleanPart) { if (isFinal && devStarted && !speechSynthesis.speaking) afterSpeak(); return; }
      if (!devStarted) {
        devStarted = true;
        abortListening();
        devSeq = (speakBrowser._seq = (speakBrowser._seq || 0) + 1);
        if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
        S.speaking = true; setStatus("speaking");
      }
      const { voice, isTelugu, lang } = selectVoiceFor(cleanPart);
      const cfg = EMO_TUNE[emo] || EMO_TUNE.playful;
      const u = new SpeechSynthesisUtterance(cleanPart);
      if (voice) u.voice = voice;
      u.lang = lang;
      u.rate = isTelugu ? cfg.teRate : cfg.enRate;
      u.pitch = cfg.pitch;
      if (isFinal) {
        const done = () => { if (speakBrowser._seq === devSeq) afterSpeak(); };
        u.onend = done; u.onerror = done;
      }
      speechSynthesis.speak(u);
    };

    // ---- Path B: Pipelined Gemini 3.8 Streaming PCM + Real-Time Word Sync ----
    let gemQueued = 0, gemActive = false, gemFailed = false, llmFinished = false;
    let gemCtrl = null, gemNextT = 0, gemLastNode = null, gemChain = Promise.resolve();
    let finalFullClean = "";
    const segStates = []; // { text, tokens, wordIdx, startT, dur, estDur, done }
    let rafId = 0, syncStopped = false;

    const flushFullSync = () => {
      if (syncStopped) return;
      syncStopped = true;
      cancelAnimationFrame(rafId);
      const el = getLivePre?.();
      if (el && finalFullClean) el.textContent = finalFullClean;
      if ($("feed")) $("feed").scrollTop = $("feed").scrollHeight;
      if (S.syncCancel === flushFullSync) S.syncCancel = null;
    };

    const startSyncLoop = (actx) => {
      if (rafId || syncStopped) return;
      S.syncCancel = flushFullSync;
      const tick = () => {
        if (syncStopped) return;
        const el = getLivePre?.();
        if (el) {
          const now = actx.currentTime;
          const outParts = [];
          for (const seg of segStates) {
            if (!seg.startT || now < seg.startT) continue;
            const total = seg.done ? Math.max(0.15, seg.dur) : Math.max(seg.dur, seg.estDur);
            const frac = Math.min(1, (now - seg.startT) / total);
            const count = Math.max(1, Math.ceil(frac * seg.wordIdx.length));
            const endTok = seg.wordIdx[Math.min(count - 1, seg.wordIdx.length - 1)] + 1;
            outParts.push(seg.tokens.slice(0, endTok).join(""));
          }
          if (outParts.length) {
            el.textContent = outParts.join(" ");
            if ($("feed")) $("feed").scrollTop = $("feed").scrollHeight;
          }
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    };

    const enqueueGeminiSegment = (segText) => {
      if (gemFailed || codeSeen || S.muted) return;
      const cleanSeg = String(segText || "").trim();
      if (!cleanSeg) return;
      if (!gemActive) {
        gemActive = true;
        abortListening();
        stopSpeaking();
        gemCtrl = new AbortController();
        S.ttsAbort = gemCtrl;
        S.speaking = true;
        setStatus("speaking", `GEMINI 3.8 // ${getGeminiVoice().toUpperCase()}`);
      }
      const tokens = cleanSeg.split(/(\s+)/);
      const wordIdx = [];
      for (let i = 0; i < tokens.length; i++) if (tokens[i].trim()) wordIdx.push(i);
      const seg = { text: cleanSeg, tokens, wordIdx, startT: 0, dur: 0, estDur: Math.max(0.8, cleanSeg.length * 0.068), done: false };
      segStates.push(seg);

      const ctrl = gemCtrl;
      gemChain = gemChain.then(async () => {
        if (gemFailed || ctrl.signal.aborted || S.muted) return;
        const actx = await ensureAudioCtx();
        if (!actx) { gemFailed = true; return; }
        startSyncLoop(actx);

        const st = await streamGeminiPCM(cleanSeg, emo || MOOD_EMO[window.VENNELA?.Persona?.mood] || "happy", ctrl, (f32, rate, label) => {
          if (ctrl.signal.aborted || S.muted) return;
          const buf = actx.createBuffer(1, f32.length, rate);
          buf.getChannelData(0).set(f32);
          const node = actx.createBufferSource();
          node.buffer = buf;
          node.connect(actx.destination);
          const at = gemNextT ? Math.max(actx.currentTime + 0.02, gemNextT) : (actx.currentTime + 0.12);
          if (!seg.startT) {
            seg.startT = at;
            setStatus("speaking", "VOCAL OUTPUT // " + label);
          }
          node.start(at);
          gemNextT = at + buf.duration;
          seg.dur += buf.duration;
          S.audioNodes.push(node);
          gemLastNode = node;
          node.onended = () => {
            S.audioNodes = S.audioNodes.filter((n) => n !== node);
            if (llmFinished && node === gemLastNode && !S.audioNodes.length) {
              flushFullSync();
              if (S.ttsAbort === ctrl) S.ttsAbort = null;
              afterSpeak();
            }
          };
        });
        if (!st?.ok && !ctrl.signal.aborted && !S.muted) {
          const unary = await ttsGemini(cleanSeg, emo || MOOD_EMO[window.VENNELA?.Persona?.mood] || "happy", ctrl);
          if (unary?.blob && !ctrl.signal.aborted && !S.muted) {
            const arr = await unary.blob.arrayBuffer();
            const decoded = await actx.decodeAudioData(arr);
            if (!ctrl.signal.aborted && !S.muted) {
              const node = actx.createBufferSource();
              node.buffer = decoded;
              node.connect(actx.destination);
              const at = gemNextT ? Math.max(actx.currentTime + 0.02, gemNextT) : (actx.currentTime + 0.08);
              seg.startT = at;
              setStatus("speaking", "VOCAL OUTPUT // " + unary.label);
              node.start(at);
              gemNextT = at + decoded.duration;
              seg.dur = decoded.duration;
              S.audioNodes.push(node);
              gemLastNode = node;
              node.onended = () => {
                S.audioNodes = S.audioNodes.filter((n) => n !== node);
                if (llmFinished && node === gemLastNode && !S.audioNodes.length) {
                  flushFullSync();
                  if (S.ttsAbort === ctrl) S.ttsAbort = null;
                  afterSpeak();
                }
              };
              seg.done = true;
              return;
            }
          }
          gemFailed = true;
        }
        seg.done = true;
      }).catch((e) => {
        if (e?.name !== "AbortError") gemFailed = true;
      });
    };

    return {
      holdsText() {
        return syncVoiceText && !codeSeen;
      },
      push(fullRaw) {
        if (/```/.test(fullRaw)) { codeSeen = true; return; }
        if (!emo) {
          if (fullRaw.trimStart().startsWith("[") && !fullRaw.includes("]")) return;
          emo = emotionOf(fullRaw);
        }
        const safeRaw = String(fullRaw || "").replace(/\[(?:REMEMBER|EMO)[^\]]*$/i, "");
        const cleaned = toRawSafe(safeRaw);
        if (useDevice) {
          const ready = cleaned.replace(/([.!?।])\s+/g, "$1\n").split("\n");
          while (ready.length - 1 > devSpoken) {
            devActive = true;
            queueDevice(ready[devSpoken++], false);
          }
        } else if (useGeminiStream) {
          const readySegs = splitSpokenSegments(cleaned, false);
          while (readySegs.length > gemQueued) {
            enqueueGeminiSegment(readySegs[gemQueued++]);
          }
        }
      },
      finish(fullRaw) {
        finalFullClean = toRawSafe(String(fullRaw || ""));
        if (useDevice && devActive) {
          const cleaned = toRawSafe(String(fullRaw || "").replace(/```[\s\S]*?```/g, " Code is ready on your screen. "));
          const all = cleaned.replace(/([.!?।])\s+/g, "$1\n").split("\n").filter(Boolean);
          const rest = all.slice(devSpoken).join(" ").trim();
          if (rest) queueDevice(rest, true);
          else if (devStarted) {
            const check = () => { if (speakBrowser._seq === devSeq && !speechSynthesis.speaking) afterSpeak(); else if (speakBrowser._seq === devSeq) setTimeout(check, 200); };
            check();
          }
          return true;
        }
        if (useGeminiStream && !codeSeen) {
          const cleaned = finalFullClean;
          const allSegs = splitSpokenSegments(cleaned, true);
          while (allSegs.length > gemQueued) {
            enqueueGeminiSegment(allSegs[gemQueued++]);
          }
          if (gemActive) {
            gemChain.then(() => {
              llmFinished = true;
              if (gemFailed) {
                flushFullSync();
                if (!gemCtrl?.signal.aborted && !S.muted) speak(fullRaw);
                return;
              }
              if (!S.audioNodes.length && !gemCtrl?.signal.aborted) {
                flushFullSync();
                if (S.ttsAbort === gemCtrl) S.ttsAbort = null;
                afterSpeak();
              }
            });
            return true;
          }
        }
        return false;
      }
    };
  }

  async function send(override) {
    if (S.busy && !override) { S.abort?.abort(); return; }
    const text = (override ?? ($("prompt")?.value || "")).trim();
    if (!text && !S.img) return;
    const apiKey = ($("apiKey")?.value || "").trim();
    if (!override && $("prompt")) $("prompt").value = "";

    const parts = [];
    if (text) parts.push({ text });
    let prevUrl = null;
    if (S.img) { parts.push({ inlineData: { mimeType: S.img.mime, data: S.img.data } }); prevUrl = S.img.url; clearAtt(); }
    appendMsg("YOU", text || "[Image attached]", true, prevUrl);

    const local = !prevUrl ? localCommand(text) : null;
    if (local) {
      S.history.push({ role: "user", parts }, { role: "model", parts: [{ text: local.text }] });
      persistHistory(); appendMsg("VENNELA", local.text); beep(860, 0.06, "triangle");
      if (local.quiet) setStatus("idle"); else speak(local.text);
      return;
    }

    if (!apiKey) { $("keyDrawer")?.classList.add("open"); const m = "Tap KEY above, paste your Gemini API key, and tap SAVE & HIDE."; appendMsg("VENNELA", m); speak(m); return; }

    beep(580, 0.05);
    const snap = S.history.length;
    S.history.push({ role: "user", parts });
    if (S.history.length > 18) {
      const old = S.history.splice(0, S.history.length - 12);
      const snip = old.map((h) => `${h.role === "user" ? "N" : "V"}:${(h.parts.find((p) => p.text)?.text || "").slice(0, 60)}`).join(" | ");
      S.summary = `${S.summary ? S.summary + " | " : ""}${snip}`.slice(-700);
    }

    syncFacts(); renderMem();
    S.abort = new AbortController(); S.busy = true;
    if ($("sendBtn")) $("sendBtn").textContent = "STOP";

    let liveCard = null, livePre = null;
    const ensureLiveCard = () => {
      if (!liveCard) {
        liveCard = document.createElement("div"); liveCard.className = "entry";
        const meta = document.createElement("div"); meta.className = "meta";
        meta.textContent = `VENNELA // ${new Date().toLocaleTimeString([], { hour12: false })}`;
        livePre = document.createElement("pre"); livePre.className = "raw";
        livePre.textContent = "...";
        liveCard.append(meta, livePre); $("feed")?.appendChild(liveCard);
        if ($("feed")) $("feed").scrollTop = $("feed").scrollHeight;
      }
      return livePre;
    };
    const streamer = createStreamSpeaker(() => livePre);

    try {
      const out = await window.VENNELA.Brain.ask({
        apiKey, preferredModel: $("modelSel")?.value, userText: text,
        history: S.history, summary: S.summary, state: S, toolCtx,
        onStatus: setStatus,
        onChunk: (_delta, full) => {
          ensureLiveCard();
          streamer.push(full);
          if (!streamer.holdsText()) {
            const safeDisplay = String(full || "").replace(/\[(?:REMEMBER|EMO)[^\]]*$/i, "");
            livePre.textContent = toRawSafe(safeDisplay);
            if ($("feed")) $("feed").scrollTop = $("feed").scrollHeight;
          }
        },
        signal: S.abort.signal
      });
      S.model = out.model; S.ms = out.ms;
      if ($("tModel")) $("tModel").textContent = out.model.replace("gemini-", "").toUpperCase();
      if ($("tLat")) $("tLat").textContent = `${out.ms} ms`;
      fillModels(out.model);
      const cleanOut = toRawSafe(out.text);
      S.history.push({ role: "model", parts: [{ text: cleanOut || "Done." }] });
      S.busy = false; if ($("sendBtn")) $("sendBtn").textContent = "SEND";
      if (!S.speaking) setStatus("idle");
      beep(860, 0.06, "triangle");
      captureRemember(out.text); persistHistory();

      if (/```/.test(out.text)) {
        if (liveCard) liveCard.remove();
        appendMsg("VENNELA", out.text);
        speak(out.text);
      } else {
        ensureLiveCard();
        if (!streamer.holdsText()) {
          livePre.textContent = cleanOut;
        }
        if (!streamer.finish(out.text)) {
          speak(out.text, streamer.holdsText() ? { el: livePre, text: cleanOut } : null);
        }
      }
    } catch (err) {
      if (liveCard) liveCard.remove();
      S.history.length = snap; S.busy = false; if ($("sendBtn")) $("sendBtn").textContent = "SEND"; setStatus("idle");
      if (err.name === "AbortError") return;
      if (err.isKey) $("keyDrawer")?.classList.add("open");
      const msg = `Connection issue: ${err.message || "Unknown error"}`;
      appendMsg("VENNELA", msg);
      speak(err.isKey ? "Your API key looks invalid. Please paste a fresh key." : "I could not connect right now. Check the message on screen.");
    } finally { S.abort = null; }
  }

  (function unlockAudioOnce() {
    let done = false;
    function unlock() {
      if (done) return; done = true;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          if (!S.actx) S.actx = new AC();
          if (S.actx.state === "suspended") S.actx.resume().catch(() => {});
        }
        sharedAudio.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=";
        sharedAudio.play().catch(() => {});
      } catch {}
    }
    document.addEventListener("pointerdown", unlock, { once: true });
    document.addEventListener("keydown", unlock, { once: true });
  })();

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const START_TIMEOUT_MS = 7000;   // Wait up to 7s for user to begin speaking
  const SILENCE_MS = 2500;         // Wait 2.5s of silence after last spoken word
  const WAKE_SILENCE_MS = 1400;    // Quicker cutoff for wake-word listener
  const MAX_LISTEN_MS = 45000;     // Allow long sentences up to 45s

  function abortListening() {
    clearTimeout(S.silenceTimer); clearTimeout(S.maxListenTimer);
    if (S.rec) { S.rec._aborted = true; try { S.rec.abort(); } catch {} S.rec = null; }
    S.listeningWake = false;
    if (S.mode === "listening") setStatus("idle");
  }

  function finishListening() {
    clearTimeout(S.silenceTimer); clearTimeout(S.maxListenTimer);
    if (S.rec) { try { S.rec.stop(); } catch {} }
  }

  function listen(wake = false) {
    if (!SR) { if (!wake) appendMsg("VENNELA", "Voice input requires Chrome."); return; }
    if (S.busy || S.speaking || speechSynthesis?.speaking) return;

    // If user taps MIC/Core again while already listening manually, finish & send immediately
    if (!wake && S.mode === "listening" && !S.listeningWake && S.rec) {
      finishListening();
      return;
    }

    abortListening();
    S.listeningWake = Boolean(wake);

    const r = new SR();
    r.lang = "en-IN";
    r.continuous = true;
    r.interimResults = true;
    r._aborted = false;
    S.rec = r;
    let liveText = "";
    let hasSpoken = false;

    setStatus("listening", wake ? "AUTO // SAY VENNELA OR CLAP" : "LISTENING // TAP DONE TO SEND");

    const armSilenceTimer = () => {
      clearTimeout(S.silenceTimer);
      const wait = wake ? WAKE_SILENCE_MS : SILENCE_MS;
      S.silenceTimer = setTimeout(() => { try { r.stop(); } catch {} }, wait);
    };

    // Before first word, give generous start window (never cut off at 0.8s)
    if (!wake) {
      S.silenceTimer = setTimeout(() => { if (!hasSpoken) { try { r.stop(); } catch {} } }, START_TIMEOUT_MS);
    }
    S.maxListenTimer = setTimeout(() => { try { r.stop(); } catch {} }, MAX_LISTEN_MS);

    r.onspeechstart = () => {
      hasSpoken = true;
      armSilenceTimer();
    };

    r.onresult = (e) => {
      const segs = [];
      for (let i = 0; i < e.results.length; i++) {
        const txt = String(e.results[i][0]?.transcript || "").trim();
        if (!txt) continue;
        const prev = segs[segs.length - 1];
        if (prev && txt.toLowerCase().startsWith(prev.toLowerCase())) {
          segs[segs.length - 1] = txt;
        } else if (!prev || txt.toLowerCase() !== prev.toLowerCase()) {
          segs.push(txt);
        }
      }
      const combined = segs.join(" ").trim();
      if (combined) {
        hasSpoken = true;
        liveText = combined;
        if (!wake && $("prompt")) $("prompt").value = liveText;
        armSilenceTimer();
      }
    };

    r.onerror = (ev) => {
      if (r._aborted) return;
      if (ev?.error && ev.error !== "no-speech" && ev.error !== "aborted") {
        logTool("MIC", `Error: ${ev.error}`);
      }
      if (S.mode === "listening") { S.listeningWake = false; setStatus("idle"); }
    };

    r.onend = () => {
      clearTimeout(S.silenceTimer); clearTimeout(S.maxListenTimer);
      if (S.rec === r) S.rec = null;
      S.listeningWake = false;
      if (S.mode === "listening") setStatus("idle");
      if (r._aborted) return;

      const sp = liveText.trim();
      if (sp) {
        if (wake) {
          if (WAKE_TEST.test(sp)) {
            if (window.VENNELA?.Guard?.hasPrint?.() && !window.VENNELA.Guard.matchesEnrolledVoice()) {
              logTool("VOICE GUARD", "Wake phrase heard but voice did not match — ignored.");
            } else {
              const cmd = sp.replace(WAKE_STRIP, "").trim();
              cmd ? send(cmd) : speak(ACKS[Math.floor(Math.random() * ACKS.length)]);
            }
          }
        } else {
          if ($("prompt")) $("prompt").value = sp;
          send(sp);
        }
      }
      if (S.wake && !S.busy && !S.speaking && !speechSynthesis?.speaking) {
        setTimeout(() => S.wake && !S.busy && !S.speaking && listen(true), 450);
      }
    };
    try { r.start(); } catch { S.listeningWake = false; setStatus("idle"); }
  }

  if ($("keyBtn")) $("keyBtn").onclick = () => $("keyDrawer")?.classList.toggle("open");
  if ($("saveKeyBtn")) $("saveKeyBtn").onclick = () => { syncKey(); $("keyDrawer")?.classList.remove("open"); };
  if ($("apiKey")) $("apiKey").oninput = syncKey;
  if ($("elKey")) $("elKey").oninput = syncKey;
  if ($("moodBadge")) $("moodBadge").onclick = () => {
    const cur = window.VENNELA?.Persona?.mood || "playful";
    const nxt = MOODS[(MOODS.indexOf(cur) + 1) % MOODS.length];
    window.VENNELA?.Persona?.setMood?.(nxt);
    setMoodUI(nxt); beep(720, 0.05);
  };
  function onClapDetected() {
    if (S.busy || S.speaking) return;
    beep(820, 0.05);
    listen(false);
  }
  if ($("wakeBtn")) $("wakeBtn").onclick = () => {
    S.wake = !S.wake;
    $("wakeBtn").textContent = S.wake ? "AUTO: ON" : "AUTO: OFF";
    $("wakeBtn").classList.toggle("on", S.wake);
    if (S.wake) {
      window.VENNELA?.Guard?.startClapListener?.(onClapDetected);
      if (S.muted) listen(true);
      else speak(window.VENNELA?.Guard?.hasPrint?.()
        ? "Wake word mode active. Say my name or clap twice."
        : "Wake word mode active. Say my name or clap twice whenever you need me.");
    } else {
      window.VENNELA?.Guard?.stopClapListener?.();
      abortListening()
      if (S.mode === "listening") setStatus("idle");
    }
  };
  if ($("enrollVoiceBtn")) {
    $("enrollVoiceBtn").onclick = async () => {
      const btn = $("enrollVoiceBtn");
      btn.disabled = true; btn.textContent = "LISTENING 4s...";
      appendMsg("VENNELA", "Say a sentence or two naturally for the next 4 seconds so I can learn your voice.");
      try {
        await window.VENNELA.Guard.enroll(4);
        appendMsg("VENNELA", "Got it. I will favor your voice for wake-word commands now.");
        btn.textContent = "RE-ENROLL VOICE";
      } catch (e) {
        appendMsg("VENNELA", "Couldn't get a clear sample: " + (e.message || "try again closer to the mic."));
        btn.textContent = "ENROLL VOICE";
      } finally { btn.disabled = false; }
    };
    if (window.VENNELA?.Guard?.hasPrint?.()) $("enrollVoiceBtn").textContent = "RE-ENROLL VOICE";
  }
  if ($("clearVoiceBtn")) {
    $("clearVoiceBtn").onclick = () => {
      window.VENNELA?.Guard?.clearPrint?.();
      if ($("enrollVoiceBtn")) $("enrollVoiceBtn").textContent = "ENROLL VOICE";
      appendMsg("VENNELA", "Cleared your enrolled voice sample.");
    };
  }
  if ($("sendBtn")) $("sendBtn").onclick = () => send();
  if ($("prompt")) $("prompt").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } };
  if ($("micBtn")) $("micBtn").onclick = () => listen(false);
  if ($("neuralCore")) $("neuralCore").onclick = () => { if (S.speaking) { stopSpeaking(); return; } listen(false); };
  if ($("voiceBtn")) $("voiceBtn").onclick = () => speak(greetText());
  if ($("muteBtn")) $("muteBtn").onclick = () => { S.muted = !S.muted; if (S.muted) stopSpeaking(); $("muteBtn").textContent = S.muted ? "UNMUTE" : "MUTE"; };
  if ($("clrBtn")) $("clrBtn").onclick = () => { S.history = []; S.summary = ""; try { localStorage.removeItem(K_VMH); localStorage.removeItem(K_SUM); } catch {} if ($("feed")) $("feed").textContent = ""; appendMsg("VENNELA", "Chat cleared. Your saved memories, tasks, and notes are safe."); };

  const WAKE_NAMES = "(?:vennela|venela|vanela|vennala|venila|vennella|venella|vannela|bennela|vinela)";
  const WAKE_TEST = new RegExp("\\b" + WAKE_NAMES + "\\b", "i");
  const WAKE_STRIP = new RegExp("^.*?\\b" + WAKE_NAMES + "\\b[,:\\s]*", "i");
  const ACKS = ["Yes Naveen, I'm here.", "Listening, Naveen.", "Go ahead, Naveen."];

  function greetText() {
    const h = new Date().getHours();
    const part = h < 5 ? "You're up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    const open = S.tasks.filter((t) => !t.done).length;
    return `${part}, Naveen. All systems are online.${open ? ` You have ${open} open task${open > 1 ? "s" : ""}.` : ""}`;
  }

  function localCommand(raw) {
    const s = String(raw || "").toLowerCase().replace(/[.,!?]/g, " ").replace(/\s+/g, " ").trim();
    if (!s) return null;
    if (/^(stop|stop talking|quiet|be quiet|silence|shut up|enough)$/.test(s)) { stopSpeaking(); return { text: "Standing by.", quiet: true }; }
    if (/\bstealth (mode|protocol)\b|^(go |switch to )?stealth$/.test(s)) { setProtocol("STEALTH"); return { text: "Stealth protocol engaged. Display dimmed." }; }
    if (/\bred alert\b|\balert (mode|protocol)\b/.test(s)) { setProtocol("ALERT"); return { text: "Alert protocol engaged. Standing by, Naveen." }; }
    if (/\b(normal|standard) (mode|protocol)\b|\bstand down\b|\ball clear\b/.test(s)) { setProtocol("NORMAL"); return { text: "Back to normal operations." }; }
    if (/\bwhat('s| is) the time\b|\bwhat time is it\b|^(the )?time$|\bcurrent time\b|టైమ్ ఏంటి/.test(s)) return { text: `It is ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` };
    if (/\btoday'?s date\b|\bwhat('s| is) (the )?date\b|\bwhat day is it\b/.test(s)) return { text: `Today is ${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}.` };
    if (/^(run )?(a )?(system )?(diagnostics?|status report|status check|system check|sitrep)$/.test(s)) {
      const open = S.tasks.filter((t) => !t.done).length;
      return { text: `All systems nominal. Core ${S.model ? S.model.replace("gemini-", "") : "on standby"}${S.ms ? `, ${S.ms} milliseconds` : ""}. Network ${navigator.onLine ? "online" : "offline"}, battery ${S.bat}. ${open} open task${open === 1 ? "" : "s"}, ${S.memory.length} memories, ${S.timers.length} active timer${S.timers.length === 1 ? "" : "s"}.` };
    }
    return null;
  }

  function captureRemember(raw) {
    const re = /\[REMEMBER:\s*([^\]]+)\]/gi;
    let m, added = 0;
    while ((m = re.exec(String(raw || ""))) !== null) {
      const fact = m[1].replace(/\s+/g, " ").trim().slice(0, 220);
      if (fact && !S.memory.some((x) => x.toLowerCase() === fact.toLowerCase())) { S.memory.push(fact); added++; }
    }
    if (added) { saveMem(); renderMem(); logTool("memory", `+${added} saved`); }
  }

  syncFacts(); renderMem();
  try { S.summary = localStorage.getItem(K_SUM) || ""; } catch {}
  const restored = loadArr(K_VMH).filter((h) => h && (h.role === "user" || h.role === "model") && Array.isArray(h.parts) && h.parts.every((p) => p && typeof p.text === "string"));
  while (restored.length && restored[0].role !== "user") restored.shift();
  S.history = restored.slice(-12);
  [`Neural core initialised. ${S.memory.length} memories loaded${S.history.length ? ", previous conversation restored" : ""}.`, greetText()]
    .forEach((line, i) => setTimeout(() => appendMsg("VENNELA // BOOT", line), 450 * (i + 1)));

  const cv = $("neuralCore"), gv = $("miniGyro");
  if (!cv || !gv) return;
  const ctx = cv.getContext("2d"), gctx = gv.getContext("2d");
  resizeCore = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2), r = cv.getBoundingClientRect();
    const w = Math.max(220, Math.round(r.width)), h = Math.max(220, Math.round(r.height));
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resizeCore(); addEventListener("resize", resizeCore);

  const nodes = [], edges = [];
  const shell = (cnt, r0, r1, id) => {
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < cnt; i++) {
      const y = 1 - (i / Math.max(1, cnt - 1)) * 2, ry = Math.sqrt(Math.max(0, 1 - y * y)), th = ga * i + id * 1.1;
      const r = r0 + (r1 - r0) * (((i * 73) % 100) / 100);
      nodes.push({ x: Math.cos(th) * ry * r, y: y * r, z: Math.sin(th) * ry * r, s: id, sz: id === 0 ? 1.85 : id === 1 ? 1.45 : 1.15, sp: id === 2 && i % 3 === 0 ? 1.14 + (i % 5) * 0.025 : 0, ph: i * 0.45 });
    }
  };
  shell(46, 0.24, 0.45, 0); shell(96, 0.54, 0.78, 1); shell(90, 0.84, 1.0, 2);
  for (let i = 0; i < nodes.length; i++) {
    let k = 0;
    for (let j = i + 1; j < nodes.length; j++) {
      if (Math.abs(nodes[i].s - nodes[j].s) > 1) continue;
      if (Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y, nodes[i].z - nodes[j].z) < (nodes[i].s === 0 ? 0.34 : 0.36)) { edges.push([i, j, nodes[i].s]); if (++k >= 3) break; }
    }
  }

  let rotY = 0, rotX = 0.28;
  const proj = (x, y, z, cx, cy, rad, cY, sY, cX, sX) => {
    const x1 = x * cY - z * sY, z1 = x * sY + z * cY, y2 = y * cX - z1 * sX, z2 = y * sX + z1 * cX, sc = 3.1 / (3.1 + z2);
    return { sx: cx + x1 * rad * sc, sy: cy + y2 * rad * sc, z: z2, sc };
  };
  function render(now) {
    const r = cv.getBoundingClientRect(), w = Math.max(220, r.width), h = Math.max(220, r.height), cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.39;
    const spd = S.mode === "thinking" ? 2.5 : S.mode === "speaking" ? 1.85 : S.mode === "listening" ? 1.5 : 1;
    rotY += 0.0055 * spd; rotX = 0.25 + Math.sin(now * 0.0007) * 0.22;

    ctx.globalCompositeOperation = "source-over"; ctx.clearRect(0, 0, w, h);
    const bg = ctx.createRadialGradient(cx, cy, R * 0.12, cx, cy, R * 1.24);
    bg.addColorStop(0, "rgba(255,150,20,.28)"); bg.addColorStop(0.6, "rgba(180,65,0,.14)"); bg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R * 1.24, 0, Math.PI * 2); ctx.fill();

    ctx.globalCompositeOperation = "lighter";
    const cY = Math.cos(rotY), sY = Math.sin(rotY), cX = Math.cos(rotX), sX = Math.sin(rotX);
    const br = S.mode === "speaking" ? 1 + Math.sin(now * 0.022) * 0.055 : S.mode === "thinking" ? 1 + Math.sin(now * 0.014) * 0.035 : 1 + Math.sin(now * 0.003) * 0.015;
    const pts = nodes.map((n) => { const p = br + Math.sin(now * 0.004 + n.ph) * 0.022; return proj(n.x * p, n.y * p, n.z * p, cx, cy, R, cY, sY, cX, sX); });

    for (const [a, b, sh] of edges) {
      const p1 = pts[a], p2 = pts[b], al = Math.max(0.06, Math.min(0.62, (1.15 - (p1.z + p2.z) * 0.45) * 0.42));
      ctx.strokeStyle = sh === 0 ? `rgba(255,200,95,${al})` : sh === 1 ? `rgba(255,130,18,${al * 0.85})` : `rgba(235,92,10,${al * 0.72})`;
      ctx.lineWidth = sh === 0 ? 1.15 : 0.85; ctx.beginPath(); ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.stroke();
    }
    for (let k = 0; k < 3; k++) {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(rotY * (k % 2 ? -0.85 : 1.1) + k * 1.15); ctx.scale(1, 0.52 + k * 0.16);
      ctx.strokeStyle = k === 0 ? "rgba(255,220,130,.75)" : "rgba(255,132,18,.45)"; ctx.lineWidth = k === 0 ? 3.2 : 2;
      ctx.shadowColor = "#ff8c00"; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(0, 0, R * (0.48 + k * 0.18) * br, 0.2, Math.PI * 1.35); ctx.stroke(); ctx.restore();
    }
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i], p = pts[i], al = Math.max(0.14, Math.min(0.95, 0.78 - p.z * 0.45));
      if (n.sp) { const sp = proj(n.x * n.sp * br, n.y * n.sp * br, n.z * n.sp * br, cx, cy, R, cY, sY, cX, sX); ctx.strokeStyle = `rgba(255,145,30,${al * 0.55})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(sp.sx, sp.sy); ctx.stroke(); }
      ctx.fillStyle = n.s === 0 ? `rgba(255,232,160,${al})` : `rgba(255,150,32,${al})`;
      ctx.beginPath(); ctx.arc(p.sx, p.sy, Math.max(0.8, n.sz * p.sc), 0, Math.PI * 2); ctx.fill();
    }
    const cs = R * (S.mode === "speaking" ? 0.34 : 0.27) * br;
    const nuc = ctx.createRadialGradient(cx, cy, 1, cx, cy, cs);
    nuc.addColorStop(0, "rgba(255,255,240,1)"); nuc.addColorStop(0.25, "rgba(255,215,110,.92)"); nuc.addColorStop(0.6, "rgba(255,125,10,.48)"); nuc.addColorStop(1, "rgba(255,80,0,0)");
    ctx.fillStyle = nuc; ctx.beginPath(); ctx.arc(cx, cy, cs, 0, Math.PI * 2); ctx.fill();

    gctx.clearRect(0, 0, gv.width, gv.height); gctx.save(); gctx.translate(gv.width / 2, gv.height / 2);
    gctx.rotate(now * 0.0012); gctx.strokeStyle = "rgba(255,165,50,.78)"; gctx.lineWidth = 2; gctx.beginPath(); gctx.arc(0, 0, 32, 0, Math.PI * 1.45); gctx.stroke();
    gctx.rotate(-now * 0.0026); gctx.strokeStyle = "#ffd27d"; gctx.lineWidth = 2.4; gctx.beginPath(); gctx.arc(0, 0, 16, 0, Math.PI * 2); gctx.stroke();
    gctx.restore();
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
})();
