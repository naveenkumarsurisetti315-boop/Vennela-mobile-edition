(() => {
  "use strict";

  const K = { API: "VENNELA_API_V6", EL_KEY: "VENNELA_EL_KEY_V6", EL_VOICE: "VENNELA_EL_VOICE_V6", MEM: "VENNELA_MEM_V6", TSK: "VENNELA_TSK_V6", NTS: "VENNELA_NTS_V6" };
  const DEFAULT_VOICE = "21m00Tcm4TlvDq8ikWAM";
  const MOODS = ["playful", "focus", "comfort"];
  const $ = (id) => document.getElementById(id);
  const loadArr = (k) => { try { const a = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
  const saveArr = (k, a) => { try { localStorage.setItem(k, JSON.stringify(a)); } catch {} };

  const S = {
    mode: "idle", proto: "NORMAL", muted: false, wake: false, busy: false, speaking: false, abort: null,
    ttsAbort: null, audio: null, audioUrl: null,
    history: [], summary: "", img: null, cam: null, rec: null, actx: null,
    model: "", ms: 0, bat: "N/A", timers: [],
    memory: loadArr(K.MEM), tasks: loadArr(K.TSK), notes: loadArr(K.NTS)
  };
  let resizeCore = () => {};

  // Memory + history persistence (shared with the SAVED modal in memory.js)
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
      $("view-hud").classList.toggle("on", b.dataset.tab === "hud");
      $("view-ops").classList.toggle("on", b.dataset.tab === "ops");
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
    $("coreStatus").textContent = label || map[mode] || "MATRIX ACTIVE";
    $("micBtn").classList.toggle("rec", mode === "listening");
  }
  function setMoodUI(m) {
    const up = String(m || "playful").toUpperCase();
    document.body.setAttribute("data-mood", up);
    $("moodBadge").textContent = up;
  }

  function setProtocol(p) {
    const up = String(p || "").toUpperCase();
    S.proto = ["NORMAL", "STEALTH", "ALERT"].includes(up) ? up : "NORMAL";
    document.body.classList.remove("proto-stealth", "proto-alert");
    if (S.proto === "STEALTH") document.body.classList.add("proto-stealth");
    if (S.proto === "ALERT") { document.body.classList.add("proto-alert"); beep(240, 0.16, "sawtooth"); }
    $("protoBadge").textContent = S.proto;
    return S.proto;
  }

  function renderSimple(id, cnt, arr, empty, onDel) {
  	const el = $(id); el.textContent = ""; $(cnt).textContent = arr.length;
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
    const el = $("taskList"); el.textContent = ""; $("taskCnt").textContent = S.tasks.length;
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
    const el = $("tmList"); el.textContent = ""; $("tmCnt").textContent = S.timers.length;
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
    const box = $("tLog");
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
      const feed = $("feed"), card = document.createElement("div");
      card.className = "entry";
      const a = document.createElement("a");
      a.href = url; a.target = "_blank"; a.rel = "noopener";
      a.className = "pill on"; a.style.display = "inline-block"; a.style.textDecoration = "none";
      a.textContent = label || "OPEN LINK";
      card.appendChild(a);
      feed.appendChild(card); feed.scrollTop = feed.scrollHeight;
    },
    getTelemetry: () => ({ time: new Date().toLocaleTimeString(), ...
  };
 () => ({ time: new Date().toLocaleTimeString(), online: navigator.onLine, battery: S.bat, model: S.model || "standby", latencyMs: S.ms, mood: window.VENNELA.Persona.mood, protocol: S.proto, timers: S.timers.length, tasks: S.tasks.length, notes: S.notes.length, memories: S.memory.length })
  };
  setInterval(() => {
    $("tTime").textContent = new Date().toLocaleTimeString([], { hour12: false });
    $("tNet").textContent = navigator.onLine ? "ONLINE" : "OFFLINE";
    const now = Date.now(); let hit = false;
    S.timers = S.timers.filter((t) => {
      if (t.end <= now) { hit = true; beep(900, 0.2, "square"); appendMsg("VENNELA // TIMER", `Timer finished: ${t.lbl}.`); speak(`Timer complete, Naveen: ${t.lbl}`); return false; }
      return true;
    });
    if (S.timers.length || hit) renderTimers();
  }, 1000);
  navigator.getBattery?.().then((b) => { const u = () => { S.bat = `${Math.round(b.level * 100)}%${b.charging ? " CHG" : ""}`; $("tBat").textContent = S.bat; }; u(); b.onlevelchange = u; b.onchargingchange = u; }).catch(() => {});

  function appendMsg(sender, raw, isUser = false, imgUrl = null) {
    const feed = $("feed"), card = document.createElement("div");
    card.className = "entry" + (isUser ? " user" : "");
    const meta = document.createElement("div"); meta.className = "meta";
    meta.textContent = `${sender} // ${new Date().toLocaleTimeString([], { hour12: false })}`;
    card.appendChild(meta);
    const toRaw = window.VENNELA.Persona.toRawText, text = String(raw || "");
    const re = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
    let last = 0, m, hasCode = false;
    if (!isUser) {
      while ((m = re.exec(text)) !== null) {
        hasCode = true;
        if (m.index > last) { const t = toRaw(text.slice(last, m.index)); if (t) { const p = document.createElement("pre"); p.className = "raw"; p.textContent = t; card.appendChild(p); } }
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
      const tail = toRaw(hasCode ? text.slice(last) : text);
      if (tail) { const p = document.createElement("pre"); p.className = "raw"; p.textContent = tail; card.appendChild(p); }
    }
    if (imgUrl) { const im = document.createElement("img"); im.className = "mimg"; im.src = imgUrl; card.appendChild(im); }
    feed.appendChild(card); feed.scrollTop = feed.scrollHeight;
  }

  function pickVoice() {
    if (!("speechSynthesis" in window)) return null;
    const vs = speechSynthesis.getVoices() || [];
    const fem = ["female", "woman", "samantha", "victoria", "karen", "veena", "aria", "jenny", "zira", "neerja", "google uk english female", "google us english"];
    const mal = ["male", "daniel", "david", "arthur", "prabhat", "rishi", "alex"];
    let best = null, top = -999;
    for (const v of vs) {
      const n = (v.name || "").toLowerCase(), l = (v.lang || "").toLowerCase();
      let sc = l.startsWith("en-in") ? 28 : l.startsWith("en") ? 20 : 0;
      if (fem.some((h) => n.includes(h))) sc += 45;
      if (v.localService) sc += 12;
      if (mal.some((h) => n.includes(h))) sc -= 60;
      if (sc > top) { top = sc; best = v; }
    }
    return best;
  }

    const USE_GEMINI_TTS = false; // false = instant voice (~0.1s), true = Gemini AI voice (2-5s wait)

  function stopSpeaking() {
    speakBrowser._seq = (speakBrowser._seq || 0) + 1;
    try { S.ttsAbort?.abort(); } catch {}
    S.ttsAbort = null;
    if (S.audio) {
      try { S.audio.pause(); S.audio.src = ""; } catch {}
      S.audio = null;
    }
    if (S.audioUrl) {
      URL.revokeObjectURL(S.audioUrl);
      S.audioUrl = null;
    }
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

  // ---- User-picked Android/browser voice (Settings -> populated once voices load) ----
  const K_SYSVOICE = "VENNELA_SYSTEM_VOICE_NAME";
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

  // Emotion-aware speed & pitch tuning for instant browser speech
  const EMO_TUNE = {
    happy:   { enRate: 1.03, teRate: 0.96, pitch: 1.03 },
    loving:  { enRate: 0.94, teRate: 0.89, pitch: 0.97 },
    caring:  { enRate: 0.93, teRate: 0.88, pitch: 0.96 },
    playful: { enRate: 1.02, teRate: 0.95, pitch: 1.02 },
    serious: { enRate: 0.98, teRate: 0.93, pitch: 0.94 },
    soft:    { enRate: 0.88, teRate: 0.84, pitch: 0.93 }
  };

  function speakBrowser(clean, emo = "playful") {
    if (S.muted || !("speechSynthesis" in window)) { afterSpeak(); return; }
    const seq = (speakBrowser._seq = (speakBrowser._seq || 0) + 1);
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();

    const cleanText = String(clean || "").replace(/[*_#`~]/g, "").trim();
    if (!cleanText) { afterSpeak(); return; }

    const voices = speechSynthesis.getVoices();
    const isTelugu = /[\u0C00-\u0C7F]/.test(cleanText);
    const targetLang = isTelugu ? "te-IN" : "en-IN";
    const langPrefix = isTelugu ? "te" : "en-IN";

    const savedName = (() => { try { return localStorage.getItem(K_SYSVOICE) || ""; } catch { return ""; } })();
    const savedVoice = savedName ? voices.find(v => v.name === savedName) : null;
    // Only apply manual dropdown voice if it matches the language (keeps Telugu auto-switching intact)
    const chosen = savedVoice && (
      (isTelugu && savedVoice.lang.toLowerCase().startsWith("te")) ||
      (!isTelugu && !savedVoice.lang.toLowerCase().startsWith("te"))
    ) ? savedVoice : null;

    // Prefer local on-device voices first for zero network lag
    const localVoices = voices.filter(v => v.localService);
    const pickFrom = (list) =>
      list.find(v => v.lang === targetLang && /Female|Neerja|Shruti|Google/i.test(v.name)) ||
      list.find(v => v.lang === targetLang) ||
      list.find(v => v.lang.startsWith(langPrefix));

    const preferred = chosen ||
      pickFrom(localVoices) ||
      pickFrom(voices) ||
      localVoices.find(v => v.lang.startsWith("en")) ||
      voices.find(v => v.lang.startsWith("en"));

    const cfg = EMO_TUNE[emo] || EMO_TUNE.playful;
    const chunks = cleanText
      .replace(/([.!?।])\s+/g, "$1\n")
      .split("\n")
      .map(s => s.trim())
      .filter(Boolean);
    if (!chunks.length) { afterSpeak(); return; }

    S.speaking = true;
    setStatus("speaking");

    const finish = () => {
      if (speakBrowser._seq !== seq) return;
      afterSpeak();
    };

    chunks.forEach((part, idx) => {
      const u = new SpeechSynthesisUtterance(part);
      if (preferred) u.voice = preferred;
      u.lang = chosen ? chosen.lang : targetLang;
      u.rate = isTelugu ? cfg.teRate : cfg.enRate;
      u.pitch = cfg.pitch;

      if (idx === chunks.length - 1) {
        u.onend = finish;
        u.onerror = finish;
      }
      speechSynthesis.speak(u);
    });
  }

  // Valid emotion tags for [EMO: ...] parsing
  const EMO_SET = { happy: 1, loving: 1, caring: 1, playful: 1, serious: 1, soft: 1 };
  const MOOD_EMO = { playful: "playful", comfort: "caring", focus: "serious" };
  function emotionOf(raw) {
    const m = /\[EMO:\s*([a-z]+)\s*\]/i.exec(String(raw || ""));
    const e = m ? m[1].toLowerCase() : "";
    return EMO_SET[e] ? e : (MOOD_EMO[window.VENNELA.Persona.mood] || "caring");
  }

  // Optional Gemini TTS engine (only runs if USE_GEMINI_TTS = true)
  const GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts";
  const GEMINI_VOICE = "Leda";
  const EMO_STYLE = {
    happy:   "warmly and cheerfully, with a smile in your voice",
    loving:  "in a soft, loving, affectionate tone",
    caring:  "gently and caringly, calm and reassuring",
    playful: "playfully and teasingly, light and energetic",
    serious: "in a clear, focused, serious tone",
    soft:    "softly and quietly, almost whispering"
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

  async function ttsGemini(text, emo, ctrl) {
    const key = ($("apiKey")?.value || "").replace(/\s+/g, "");
    if (!key || Date.now() < (S.geminiOffUntil || 0)) return null;
    setStatus("speaking", "GEMINI // GENERATING VOICE");
    const lang = /[\u0C00-\u0C7F]/.test(text) ? " in Telugu" : "";
    const prompt = `Say${lang} ${EMO_STYLE[emo] || EMO_STYLE.caring}: ${text}`;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TTS_MODEL}:generateContent?key=${encodeURIComponent(key)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_VOICE } } }
          }
        }),
        signal: ctrl.signal
      });
      if (!res.ok) {
        logTool("GEMINI TTS", res.status === 429 ? "Rate limit hit — pausing Gemini voice for 60s" : `HTTP ${res.status}`);
        if (res.status === 429) S.geminiOffUntil = Date.now() + 60 * 1000;
        return null;
      }
      const data = await res.json();
      const part = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
      if (!part) return null;
      const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType || "")?.[1]) || 24000;
      return { blob: pcmToWav(part.inlineData.data, rate), label: "GEMINI" };
    } catch (e) {
      if (e.name === "AbortError") throw e;
      return null;
    }
  }

  async function speak(raw) {
    if (S.muted) return;
    const emo = emotionOf(raw);
    const clean = window.VENNELA.Persona.toRawText(String(raw || "").replace(/```[\s\S]*?```/g, " Code is ready on your screen. ")).slice(0, 900).trim();
    if (!clean) return;
    try { S.rec?.abort(); } catch {}
    stopSpeaking();

    if (!USE_GEMINI_TTS) {
      speakBrowser(clean, emo);
      return;
    }

    const ctrl = new AbortController();
    S.ttsAbort = ctrl;
    S.speaking = true;

    try {
      const out = await ttsGemini(clean, emo, ctrl);
      if (ctrl.signal.aborted || S.muted) return;
      if (!out) return speakBrowser(clean, emo);

      const url = URL.createObjectURL(out.blob);
      const audio = new Audio(url);
      S.audioUrl = url;
      S.audio = audio;
      setStatus("speaking", "VOCAL OUTPUT // " + out.label);
      const finish = () => {
        if (S.audio === audio) S.audio = null;
        if (S.audioUrl === url) { URL.revokeObjectURL(url); S.audioUrl = null; }
        afterSpeak();
      };
      audio.onended = finish;
      audio.onerror = () => { logTool(out.label, "Audio playback failed"); finish(); };
      await audio.play();
    } catch (err) {
      if (err.name === "AbortError") return;
      speakBrowser(clean, emo);
    } finally {
      if (S.ttsAbort === ctrl) S.ttsAbort = null;
    }
  }

  
  function syncKey() {
    const k = $("apiKey").value.trim(), ok = k.length > 10;
    const ek = ($("elKey")?.value || "").trim(), ev = ($("elVoice")?.value || "").trim();
    $("keyBtn").textContent = ok ? "KEY: ARMED" : "KEY: UNSET";
    $("keyBtn").classList.toggle("on", ok);
    $("keyMsg").textContent = ok
      ? (ek ? "Gemini + ElevenLabs saved locally" : "Gemini saved (add ElevenLabs key for natural voice)")
      : "Paste your Gemini key to activate";
    if (ok) { try { localStorage.setItem(K.API, k); } catch {} window.VENNELA.Brain.resetHealth(); }
    try {
    	if (ek) localStorage.setItem(K.EL_KEY, ek); else localStorage.removeItem(K.EL_KEY);
    	if (ev) localStorage.setItem(K.EL_VOICE, ev); else localStorage.removeItem(K.EL_VOICE);
    } catch {}
  }
  try {
    const saved = localStorage.getItem(K.API) || localStorage.getItem("VENNELA_GEMINI_API_KEY") || "";
    if (saved) $("apiKey").value = saved; else $("keyDrawer").classList.add("open");
    const savedEl = localStorage.getItem(K.EL_KEY) || "";
    if (savedEl && $("elKey")) $("elKey").value = savedEl;
    const savedVoice = localStorage.getItem(K.EL_VOICE) || DEFAULT_VOICE;
    if ($("elVoice")) $("elVoice").value = savedVoice;
  } catch {}
  syncKey();

  const setAtt = (mime, data, url, lbl) => { S.img = { mime, data, url }; $("attLbl").textContent = `OPTICAL: ${lbl}`; $("attBar").style.display = "flex"; };
  const clearAtt = () => { S.img = null; $("attBar").style.display = "none"; $("imgInp").value = ""; };
  $("imgBtn").onclick = () => $("imgInp").click();
  $("rmAtt").onclick = clearAtt;
  $("imgInp").onchange = () => {
    const f = $("imgInp").files?.[0]; if (!f || !f.type.startsWith("image/")) return;
    const r = new FileReader(); r.onload = () => setAtt(f.type, String(r.result).split(",")[1], String(r.result), f.name); r.readAsDataURL(f);
  };
  const closeCam = () => { S.cam?.getTracks().forEach((t) => t.stop()); S.cam = null; $("camVid").srcObject = null; $("camMod").classList.remove("open"); };
  $("camBtn").onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return appendMsg("VENNELA", "Camera requires Chrome on localhost or HTTPS.");
    try { S.cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } }); $("camVid").srcObject = S.cam; $("camMod").classList.add("open"); }
    catch (e) { appendMsg("VENNELA", `Camera denied: ${e.message}`); }
  };
  $("camCls").onclick = closeCam;
  $("camCap").onclick = () => {
    const cv = document.createElement("canvas"); cv.width = $("camVid").videoWidth || 640; cv.height = $("camVid").videoHeight || 480;
    cv.getContext("2d").drawImage($("camVid"), 0, 0, cv.width, cv.height);
    const u = cv.toDataURL("image/jpeg", 0.85); setAtt("image/jpeg", u.split(",")[1], u, "Camera Frame"); closeCam(); beep(980, 0.06);
  };

    function createStreamSpeaker() {
    let spokenCount = 0, emo = null, seq = 0, started = false, active = false;
    const queueOne = (part, isFinal = false) => {
      const cleanPart = String(part || "").replace(/[*_#`~]/g, "").trim();
      if (!cleanPart) { if (isFinal && started && !speechSynthesis.speaking) afterSpeak(); return; }
      if (!started) {
        started = true;
        try { S.rec?.abort(); } catch {}
        seq = (speakBrowser._seq = (speakBrowser._seq || 0) + 1);
        if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
        S.speaking = true; setStatus("speaking");
      }
      const voices = speechSynthesis.getVoices();
      const isTelugu = /[\u0C00-\u0C7F]/.test(cleanPart);
      const targetLang = isTelugu ? "te-IN" : "en-IN";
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
        list.find(v => v.lang.startsWith(isTelugu ? "te" : "en-IN"));
      const preferred = chosen || pick(localVoices) || pick(voices) || voices.find(v => v.lang.startsWith("en"));
      const cfg = EMO_TUNE[emo] || EMO_TUNE.playful;

      const u = new SpeechSynthesisUtterance(cleanPart);
      if (preferred) u.voice = preferred;
      u.lang = chosen ? chosen.lang : targetLang;
      u.rate = isTelugu ? cfg.teRate : cfg.enRate;
      u.pitch = cfg.pitch;
      if (isFinal) {
        const done = () => { if (speakBrowser._seq === seq) afterSpeak(); };
        u.onend = done; u.onerror = done;
      }
      speechSynthesis.speak(u);
    };
    return {
      push(fullRaw) {
        if (S.muted || USE_GEMINI_TTS || !("speechSynthesis" in window)) return;
        if (/```/.test(fullRaw)) return;
        if (!emo) {
          if (fullRaw.trimStart().startsWith("[") && !fullRaw.includes("]")) return;
          emo = emotionOf(fullRaw);
        }
        const cleaned = window.VENNELA.Persona.toRawText(fullRaw);
        const ready = cleaned.replace(/([.!?।])\s+/g, "$1\n").split("\n");
        while (ready.length - 1 > spokenCount) {
          active = true;
          queueOne(ready[spokenCount++], false);
        }
      },
      finish(fullRaw) {
        if (!active) return false;
        const cleaned = window.VENNELA.Persona.toRawText(String(fullRaw || "").replace(/```[\s\S]*?```/g, " Code is ready on your screen. "));
        const all = cleaned.replace(/([.!?।])\s+/g, "$1\n").split("\n").filter(Boolean);
        const rest = all.slice(spokenCount).join(" ").trim();
        if (rest) queueOne(rest, true);
        else if (started) {
          const check = () => { if (speakBrowser._seq === seq && !speechSynthesis.speaking) afterSpeak(); else if (speakBrowser._seq === seq) setTimeout(check, 200); };
          check();
        }
        return true;
      }
    };
  }

  async function send(override) {
    if (S.busy && !override) { S.abort?.abort(); return; }
    const text = (override ?? $("prompt").value).trim();
    if (!text && !S.img) return;
    const apiKey = $("apiKey").value.trim();
    if (!override) $("prompt").value = "";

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

    if (!apiKey) { $("keyDrawer").classList.add("open"); const m = "Tap KEY above, paste your Gemini API key, and tap SAVE & HIDE."; appendMsg("VENNELA", m); speak(m); return; }

    beep(580, 0.05);
    const snap = S.history.length;
    S.history.push({ role: "user", parts });
    if (S.history.length > 18) {
      const old = S.history.splice(0, S.history.length - 12);
      const snip = old.map((h) => `${h.role === "user" ? "N" : "V"}:${(h.parts.find((p) => p.text)?.text || "").slice(0, 60)}`).join(" | ");
      S.summary = `${S.summary ? S.summary + " | " : ""}${snip}`.slice(-700);
    }

    syncFacts(); renderMem();
    S.abort = new AbortController(); S.busy = true; $("sendBtn").textContent = "STOP";

    let liveCard = null, livePre = null;
    const streamer = createStreamSpeaker();

    try {
      const out = await window.VENNELA.Brain.ask({
        apiKey, preferredModel: $("modelSel").value, userText: text,
        history: S.history, summary: S.summary, state: S, toolCtx,
        onStatus: setStatus,
        onChunk: (_delta, full) => {
          if (!liveCard) {
            liveCard = document.createElement("div"); liveCard.className = "entry";
            const meta = document.createElement("div"); meta.className = "meta";
            meta.textContent = `VENNELA // ${new Date().toLocaleTimeString([], { hour12: false })}`;
            livePre = document.createElement("pre"); livePre.className = "raw";
            liveCard.append(meta, livePre); $("feed").appendChild(liveCard);
          }
          livePre.textContent = window.VENNELA.Persona.toRawText(full);
          $("feed").scrollTop = $("feed").scrollHeight;
          streamer.push(full);
        },
        signal: S.abort.signal
      });
      S.model = out.model; S.ms = out.ms;
      $("tModel").textContent = out.model.replace("gemini-", "").toUpperCase();
      $("tLat").textContent = `${out.ms} ms`;
      fillModels(out.model);
      S.history.push({ role: "model", parts: [{ text: window.VENNELA.Persona.toRawText(out.text) || "Done." }] });
      S.busy = false; $("sendBtn").textContent = "SEND"; setStatus("idle"); beep(860, 0.06, "triangle");
      captureRemember(out.text); persistHistory();
      if (liveCard && !/```/.test(out.text)) {
        livePre.textContent = window.VENNELA.Persona.toRawText(out.text);
      } else {
        if (liveCard) liveCard.remove();
        appendMsg("VENNELA", out.text);
      }
      if (!streamer.finish(out.text)) speak(out.text);
    } catch (err) {
      if (liveCard) liveCard.remove();
      S.history.length = snap; S.busy = false; $("sendBtn").textContent = "SEND"; setStatus("idle");
      if (err.name === "AbortError") return;
      if (err.isKey) $("keyDrawer").classList.add("open");
      const msg = `Connection issue: ${err.message || "Unknown error"}`;
      appendMsg("VENNELA", msg);
      speak(err.isKey ? "Your API key looks invalid. Please paste a fresh key." : "I could not connect right now. Check the message on screen.");
    } finally { S.abort = null; }
  }

  // One-time audio unlock: mobile browsers can block playback that starts
  // "too late" after your last tap (e.g. after a slow image reply). Playing a
  // silent clip on your very first tap keeps later playback from being blocked.
  (function unlockAudioOnce() {
    let done = false;
    function unlock() {
      if (done) return; done = true;
      try {
        const silence = new Audio("data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=");
        silence.play().catch(() => {});
      } catch {}
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
    }
    document.addEventListener("pointerdown", unlock, { once: true });
    document.addEventListener("keydown", unlock, { once: true });
  })();

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // How long to wait, after your voice goes quiet, before treating the sentence as finished.
  const SILENCE_MS = 1400;
  // Hard safety cap so the mic never listens forever if something goes wrong.
  const MAX_LISTEN_MS = 15000;

  function listen(wake = false) {
    if (!SR) { if (!wake) appendMsg("VENNELA", "Voice input requires Chrome."); return; }
    if (S.busy || S.speaking || speechSynthesis?.speaking) return;
    try { S.rec?.abort(); } catch {}
    clearTimeout(S.silenceTimer); clearTimeout(S.maxListenTimer);

    const r = new SR();
    r.lang = "en-IN";
    r.continuous = true;    // keep the mic open across natural pauses between words
    r.interimResults = true; // so we can tell "still talking" from "went quiet"
    S.rec = r;
    let finalText = "";
    let heardAnything = false;

    setStatus("listening", wake ? "AUTO // SAY VENNELA OR CLAP" : "AUDIO CAPTURE // LISTENING");

    const armSilenceTimer = () => {
      clearTimeout(S.silenceTimer);
      S.silenceTimer = setTimeout(() => { try { r.stop(); } catch {} }, SILENCE_MS);
    };
    armSilenceTimer();
    S.maxListenTimer = setTimeout(() => { try { r.stop(); } catch {} }, MAX_LISTEN_MS);

    r.onresult = (e) => {
      heardAnything = true;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript + " ";
      }
      armSilenceTimer(); // new speech detected -> you're still talking, push the deadline out
    };
    r.onerror = () => { if (S.mode === "listening") setStatus("idle"); };
    r.onend = () => {
      clearTimeout(S.silenceTimer); clearTimeout(S.maxListenTimer);
      if (S.mode === "listening") setStatus("idle");
      const sp = finalText.trim();
      if (sp) {
        if (wake) {
          if (WAKE_TEST.test(sp)) {
            if (window.VENNELA.Guard?.hasPrint() && !window.VENNELA.Guard.matchesEnrolledVoice()) {
              logTool("VOICE GUARD", "Wake phrase heard but voice did not match enrolled print \u2014 ignored.");
            } else {
              const cmd = sp.replace(WAKE_STRIP, "").trim();
              cmd ? send(cmd) : speak(ACKS[Math.floor(Math.random() * ACKS.length)]);
            }
          }
        } else {
          $("prompt").value = sp; send(sp);
        }
      } else if (!heardAnything && wake) {
        // silence or unrecognized sound in wake mode -> just keep listening, say nothing
      }
      if (S.wake && !S.busy && !S.speaking && !speechSynthesis?.speaking) {
        setTimeout(() => S.wake && !S.busy && !S.speaking && listen(true), 450);
      }
    };
    try { r.start(); } catch { setStatus("idle"); }
  }
  
  $("keyBtn").onclick = () => $("keyDrawer").classList.toggle("open");
  $("saveKeyBtn").onclick = () => { syncKey(); $("keyDrawer").classList.remove("open"); };
  $("apiKey").oninput = syncKey;
  if ($("elKey")) $("elKey").oninput = syncKey;
  if ($("elVoice")) $("elVoice").oninput = syncKey;
  $("moodBadge").onclick = () => { const nxt = MOODS[(MOODS.indexOf(window.VENNELA.Persona.mood) + 1) % MOODS.length]; window.VENNELA.Persona.setMood(nxt); setMoodUI(nxt); beep(720, 0.05); };
  function onClapDetected() {
    if (S.busy || S.speaking) return;
    beep(820, 0.05);
    listen(false);
  }
  $("wakeBtn").onclick = () => {
    S.wake = !S.wake;
    $("wakeBtn").textContent = S.wake ? "AUTO: ON" : "AUTO: OFF";
    $("wakeBtn").classList.toggle("on", S.wake);
    if (S.wake) {
      window.VENNELA.Guard?.startClapListener(onClapDetected);
      if (S.muted) listen(true);
      else speak(window.VENNELA.Guard?.hasPrint()
        ? "Wake word mode active. Say my name or clap twice. I will favor your enrolled voice for commands."
        : "Wake word mode active. Say my name or clap twice whenever you need me.");
    } else {
      window.VENNELA.Guard?.stopClapListener();
      try { S.rec?.abort(); } catch {}
      if (S.mode === "listening") setStatus("idle");
    }
  };
  if ($("enrollVoiceBtn")) {
    $("enrollVoiceBtn").onclick = async () => {
      const btn = $("enrollVoiceBtn");
      btn.disabled = true; btn.textContent = "LISTENING 4s...";
      appendMsg("VENNELA", "Say a sentence or two, naturally, for the next 4 seconds so I can learn your voice.");
      try {
        await window.VENNELA.Guard.enroll(4);
        appendMsg("VENNELA", "Got it. I will favor your voice for wake-word commands from now on. This is a soft filter, not a lock \u2014 you can re-enroll anytime.");
        btn.textContent = "RE-ENROLL VOICE";
      } catch (e) {
        appendMsg("VENNELA", "Couldn't get a clear sample: " + (e.message || "try again closer to the mic."));
        btn.textContent = "ENROLL VOICE";
      } finally { btn.disabled = false; }
    };
    if (window.VENNELA.Guard?.hasPrint()) $("enrollVoiceBtn").textContent = "RE-ENROLL VOICE";
  }
  if ($("clearVoiceBtn")) {
    $("clearVoiceBtn").onclick = () => {
      window.VENNELA.Guard?.clearPrint();
      if ($("enrollVoiceBtn")) $("enrollVoiceBtn").textContent = "ENROLL VOICE";
      appendMsg("VENNELA", "Cleared your enrolled voice sample.");
    };
  }
  $("sendBtn").onclick = () => send();
  $("prompt").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } };
  $("micBtn").onclick = () => listen(false);
  $("neuralCore").onclick = () => { if (S.speaking) { stopSpeaking(); return; } listen(false); };
  $("voiceBtn").onclick = () => speak(greetText());
  $("muteBtn").onclick = () => { S.muted = !S.muted; if (S.muted) stopSpeaking(); $("muteBtn").textContent = S.muted ? "UNMUTE" : "MUTE"; };
  $("clrBtn").onclick = () => { S.history = []; S.summary = ""; try { localStorage.removeItem(K_VMH); localStorage.removeItem(K_SUM); } catch {} $("feed").textContent = ""; appendMsg("VENNELA", "Chat cleared. Your saved memories, tasks, and notes are safe."); };
  if ("speechSynthesis" in window) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = pickVoice; }

  // ---- Jarvis layer: wake word, offline commands, greeting, memory tags ----
  const WAKE_NAMES = "(?:vennela|venela|vanela|vennala|venila|vennella|venella|vannela|bennela|vinela)";
  const WAKE_TEST = new RegExp("\\b" + WAKE_NAMES + "\\b", "i");
  const WAKE_STRIP = new RegExp("^.*?\\b" + WAKE_NAMES + "\\b[,:\\s]*", "i");
  const ACKS = ["Yes Naveen, I'm here.", "At your service, Naveen.", "Listening, Naveen.", "Go ahead, Naveen."];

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
    if (/\bwhat('s| is) the time\b|\bwhat time is it\b|^(the )?time$|\bcurrent time\b/.test(s)) return { text: `It is ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` };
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

  // Startup: merge saved facts, restore last conversation, run boot sequence
  syncFacts(); renderMem();
  try { S.summary = localStorage.getItem(K_SUM) || ""; } catch {}
  const restored = loadArr(K_VMH).filter((h) => h && (h.role === "user" || h.role === "model") && Array.isArray(h.parts) && h.parts.every((p) => p && typeof p.text === "string"));
  while (restored.length && restored[0].role !== "user") restored.shift();
  S.history = restored.slice(-12);
  [`Neural core initialised. ${S.memory.length} memories loaded${S.history.length ? ", previous conversation restored" : ""}.`, greetText()]
    .forEach((line, i) => setTimeout(() => appendMsg("VENNELA // BOOT", line), 450 * (i + 1)));

  // 3D Fiery Golden-Amber Neural Sphere & Gyroscope
  const cv = $("neuralCore"), gv = $("miniGyro"), ctx = cv.getContext("2d"), gctx = gv.getContext("2d");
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

  let rotY = 0, rotX = 0.28, rotZ = 0;
  const proj = (x, y, z, cx, cy, rad, cY, sY, cX, sX) => {
    const x1 = x * cY - z * sY, z1 = x * sY + z * cY, y2 = y * cX - z1 * sX, z2 = y * sX + z1 * cX, sc = 3.1 / (3.1 + z2);
    return { sx: cx + x1 * rad * sc, sy: cy + y2 * rad * sc, z: z2, sc };
  };
  function render(now) {
    const r = cv.getBoundingClientRect(), w = Math.max(220, r.width), h = Math.max(220, r.height), cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.39;
    const spd = S.mode === "thinking" ? 2.5 : S.mode === "speaking" ? 1.85 : S.mode === "listening" ? 1.5 : 1;
    rotY += 0.0055 * spd; rotX = 0.25 + Math.sin(now * 0.0007) * 0.22; rotZ += 0.002 * spd;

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
    
    
