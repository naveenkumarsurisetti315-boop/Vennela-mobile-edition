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
    getTelemetry: () => ({ time: new Date().toLocaleTimeString(), online: navigator.onLine, battery: S.bat, model: S.model || "standby", latencyMs: S.ms, mood: window.VENNELA.Persona.mood, protocol: S.proto, timers: S.timers.length, tasks: S.tasks.length, notes: S.notes.length, memories: S.memory.length })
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

  function stopSpeaking() {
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
    if (S.wake) { AUTO.mutedUntil = Date.now() + 500; S.convoUntil = Date.now() + 8000; } // ignore echo tail; allow follow-up without wake word
    if (S.mode === "speaking") setStatus("idle");
    if (S.wake && !S.busy && !S.muted) {
      scheduleListen(450);
    }
  }

  function speakBrowser(clean) {
  if (S.muted || !("speechSynthesis" in window)) { afterSpeak(); return; }
  speechSynthesis.cancel();

  const cleanText = String(clean || "").replace(/[*_#`~]/g, "").trim();
  if (!cleanText) { afterSpeak(); return; }

  const u = new SpeechSynthesisUtterance(cleanText);
  const voices = speechSynthesis.getVoices();

  const isTelugu = /[\u0C00-\u0C7F]/.test(cleanText);
  const targetLang = isTelugu ? "te-IN" : "en-IN";

  const preferred =
    voices.find(v => v.lang === targetLang && /Google|Natural|Online|Female|Neerja|Shruti/i.test(v.name)) ||
    voices.find(v => v.lang === targetLang) ||
    voices.find(v => v.lang.startsWith(isTelugu ? "te" : "en-IN")) ||
    voices.find(v => v.lang.startsWith("en"));

  if (preferred) u.voice = preferred;
  u.lang = targetLang;
  u.rate = isTelugu ? 0.98 : 1.02;
  u.pitch = 1.06;

  u.onstart = () => { S.speaking = true; setStatus("speaking"); };
  u.onend = afterSpeak;
  u.onerror = afterSpeak;

  speechSynthesis.speak(u);
  }


  // Voice emotion -> ElevenLabs voice settings (lower stability = more expressive)
  const EMO_SET = {
    happy:   { stability: 0.32, similarity_boost: 0.8, style: 0.60 },
    loving:  { stability: 0.40, similarity_boost: 0.8, style: 0.55 },
    caring:  { stability: 0.50, similarity_boost: 0.8, style: 0.40 },
    playful: { stability: 0.28, similarity_boost: 0.75, style: 0.70 },
    serious: { stability: 0.65, similarity_boost: 0.8, style: 0.20 },
    soft:    { stability: 0.55, similarity_boost: 0.85, style: 0.35 }
  };
  const MOOD_EMO = { playful: "playful", comfort: "caring", focus: "serious" };
  function emotionOf(raw) {
    const m = /\[EMO:\s*([a-z]+)\s*\]/i.exec(String(raw || ""));
    const e = m ? m[1].toLowerCase() : "";
    return EMO_SET[e] ? e : (MOOD_EMO[window.VENNELA.Persona.mood] || "caring");
  }

  // ---- Voice engines: ElevenLabs (main) -> Gemini TTS (free backup) -> browser voice (last resort) ----
  const GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts";
  const GEMINI_VOICE = "Leda"; // young female. Try: Aoede, Kore, Zephyr, Autonoe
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

  // Tries several Gemini TTS models; remembers the first one that works.
  const TTS_MODELS = [GEMINI_TTS_MODEL, "gemini-2.5-flash-tts", "gemini-2.5-pro-preview-tts", "gemini-3.1-flash-tts-preview"];
  let goodModel = null;
  async function ttsGemini(text, emo, ctrl) {
    const key = ($("apiKey")?.value || "").replace(/\s+/g, "");
    if (!key) return null;
    setStatus("speaking", "GEMINI // GENERATING VOICE");
    const lang = /[\u0C00-\u0C7F]/.test(text) ? " in Telugu" : "";
    const prompt = `Say${lang} ${EMO_STYLE[emo] || EMO_STYLE.caring}: ${text}`;
    const body = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_VOICE } } }
      }
    });
    const order = goodModel ? [goodModel] : TTS_MODELS;
    for (const model of order) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctrl.signal
        });
        if (!res.ok) {
          let msg = ""; try { msg = (await res.json())?.error?.message || ""; } catch {}
          logTool("GEMINI TTS", `${model} -> HTTP ${res.status} ${msg}`.slice(0, 160));
          if (goodModel) goodModel = null;
          if (res.status === 429) return null;   // quota: other models won't help
          continue;                              // 400/403/404: try next model
        }
        const data = await res.json();
        const part = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
        if (!part) { logTool("GEMINI TTS", `${model}: no audio returned`); continue; }
        goodModel = model;
        const mime = part.inlineData.mimeType || "";
        if (/wav/i.test(mime)) {
          const bin = atob(part.inlineData.data), u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          return { blob: new Blob([u8], { type: "audio/wav" }), label: "GEMINI" };
        }
        const rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
        return { blob: pcmToWav(part.inlineData.data, rate), label: "GEMINI" };
      } catch (e) {
        if (e.name === "AbortError") throw e;
        logTool("GEMINI TTS", e.message || "Connection error");
        return null;
      }
    }
    return null;
  }

  function splitSpeech(t) {
    if (t.length <= 150) return [t];
    const sents = t.match(/[^.!?\u0964\n]+[.!?\u0964]*\s*/g) || [t];
    let first = "", i = 0;
    while (i < sents.length && first.length < 70) first += sents[i++];
    const rest = sents.slice(i).join("").trim();
    return rest ? [first.trim(), rest] : [first.trim()];
  }
  function playBlob(blob) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob), audio = new Audio(url);
      S.audio = audio; S.audioUrl = url;
      const done = () => { if (S.audio === audio) S.audio = null; if (S.audioUrl === url) { URL.revokeObjectURL(url); S.audioUrl = null; } resolve(); };
      audio.onended = done; audio.onerror = done;
      setStatus("speaking", "VOCAL OUTPUT // GEMINI");
      audio.play().catch(done);
    });
  }

  async function speak(raw) {
    if (S.muted) return;
    const emo = emotionOf(raw);
    const clean = window.VENNELA.Persona.toRawText(String(raw || "").replace(/```[\s\S]*?```/g, " Code is ready on your screen. ")).slice(0, 900).trim();
    if (!clean) return;
    killRec();
    stopSpeaking();

    const ctrl = new AbortController();
    S.ttsAbort = ctrl;
    S.speaking = true;

    try {
      const chunks = splitSpeech(clean);
      const jobs = [];
      const kick = (i) => { if (i < chunks.length && !jobs[i]) jobs[i] = ttsGemini(chunks[i], emo, ctrl).catch(() => null); };
      kick(0); kick(1);                      // short first chunk = fast first sound; the rest renders while it plays
      for (let i = 0; i < chunks.length; i++) {
        const out = await jobs[i];
        if (ctrl.signal.aborted || S.muted) return;
        if (!out) { speakBrowser(chunks.slice(i).join(" ")); return; }
        await playBlob(out.blob);
        if (ctrl.signal.aborted || S.muted) return;
      }
      afterSpeak();
    } catch (err) {
      if (err.name === "AbortError") return;
      logTool("VOICE", err.message || "Voice error");
      speakBrowser(clean);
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
    localStorage.removeItem(K.EL_KEY); localStorage.removeItem(K.EL_VOICE); // ElevenLabs removed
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
    try {
      const out = await window.VENNELA.Brain.ask({
        apiKey, preferredModel: $("modelSel").value, userText: text,
        history: S.history, summary: S.summary, state: S, toolCtx,
        onStatus: setStatus, signal: S.abort.signal
      });
      S.model = out.model; S.ms = out.ms;
      $("tModel").textContent = out.model.replace("gemini-", "").toUpperCase();
      $("tLat").textContent = `${out.ms} ms`;
      fillModels(out.model);
      S.history.push({ role: "model", parts: [{ text: window.VENNELA.Persona.toRawText(out.text) || "Done." }] });
      S.busy = false; $("sendBtn").textContent = "SEND"; setStatus("idle"); beep(860, 0.06, "triangle");
      captureRemember(out.text); persistHistory();
      appendMsg("VENNELA", out.text); speak(out.text);
    } catch (err) {
      S.history.length = snap; S.busy = false; $("sendBtn").textContent = "SEND"; setStatus("idle");
      if (err.name === "AbortError") return;
      if (err.isKey) $("keyDrawer").classList.add("open");
      const msg = `Connection issue: ${err.message || "Unknown error"}`;
      appendMsg("VENNELA", msg);
      speak(err.isKey ? "Your API key looks invalid. Please paste a fresh key." : "I could not connect right now. Check the message on screen.");
    } finally { S.abort = null; if (S.wake && S.muted) scheduleListen(400); }
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // Set true only if you want double-clap + rough voice-print. It opens a SECOND mic stream that
  // fights the browser's speech recognition on Android, which made the mic flicker on/off.
  const USE_CLAP_GUARD = false;
  // true = AUTO keeps ONE mic stream open (no Chrome speech-session restarts) and Gemini transcribes each utterance.
  const USE_AUTO_ENGINE = true;

  // Stop the current recognizer on purpose. Clearing S.rec FIRST makes its onend/onerror ignore the stop,
  // so the old listener can never restart a new one (that ping-pong was the on/off flicker).
  function killRec() {
    clearTimeout(S.recT);
    const r = S.rec; S.rec = null;
    try { r?.abort(); } catch {}
  }
  function scheduleListen(ms = 350) {
    clearTimeout(S.recT);
    if (!S.wake || USE_AUTO_ENGINE) return;
    S.recT = setTimeout(() => {
      if (S.wake && !S.rec && !S.busy && !S.speaking && !speechSynthesis?.speaking) listen(true);
    }, ms);
  }

  function listen(wake = false) {
    if (!SR) { if (!wake) appendMsg("VENNELA", "Voice input requires Chrome."); return; }
    if (S.busy || S.speaking || speechSynthesis?.speaking) return;
    killRec();
    const r = new SR();
    r.lang = "en-IN"; r.maxAlternatives = 1; r.interimResults = false;
    r.continuous = !!wake;               // auto mode keeps ONE session open instead of restarting per phrase
    S.rec = r;
    const t0 = Date.now();
    let heard = false, fatal = false;
    setStatus("listening", wake ? "AUTO // SAY VENNELA" : "AUDIO CAPTURE // LISTENING");

    r.onresult = (e) => {
      if (S.rec !== r) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (!e.results[i].isFinal) continue;
        const sp = String(e.results[i][0]?.transcript || "").trim();
        if (!sp) continue;
        heard = true; S.recFails = 0;
        if (wake) {
          if (!WAKE_TEST.test(sp)) continue;
          if (USE_CLAP_GUARD && window.VENNELA.Guard?.hasPrint() && !window.VENNELA.Guard.matchesEnrolledVoice()) {
            logTool("VOICE GUARD", "Wake phrase heard but voice did not match enrolled print \u2014 ignored.");
            continue;
          }
          const cmd = sp.replace(WAKE_STRIP, "").trim();
          killRec();                       // finished listening; the reply's speech re-arms auto mode
          cmd ? send(cmd) : speak(ACKS[Math.floor(Math.random() * ACKS.length)]);
          return;
        }
        $("prompt").value = sp; send(sp);
      }
    };
    r.onerror = (e) => {
      if (S.rec !== r) return;
      const err = e && e.error;
      if (err === "not-allowed" || err === "service-not-allowed") {
        fatal = true; S.wake = false; killRec();
        $("wakeBtn").textContent = "AUTO: OFF"; $("wakeBtn").classList.remove("on");
        setStatus("idle");
        appendMsg("VENNELA", "Microphone permission is blocked for this page. Allow the mic in Chrome's site settings, then turn AUTO on again.");
      } else if (err === "audio-capture") {
        S.recFails = (S.recFails || 0) + 3;   // another app/tab is holding the mic: back off
      }
    };
    r.onend = () => {
      if (S.rec !== r) return;               // replaced or stopped on purpose: do nothing
      S.rec = null;
      if (fatal) return;
      if (S.wake) {
        // Very short sessions with no speech = trouble: slow down instead of rapid on/off.
        if (!heard && Date.now() - t0 < 1500) S.recFails = (S.recFails || 0) + 1; else if (heard) S.recFails = 0;
        scheduleListen(Math.min(300 * Math.pow(2, S.recFails || 0), 5000));
        // keep the AUTO label steady while waiting to re-arm (no idle/listening flicker)
      } else if (S.mode === "listening") setStatus("idle");
    };
    try { r.start(); } catch { S.rec = null; if (S.wake) scheduleListen(1500); else setStatus("idle"); }
  }


  // ---- AUTO engine: always-on mic (getUserMedia) + local voice-activity detection ----
  // The mic stays open continuously, so there is no on/off flicker and no words are lost between sessions.
  // Each finished utterance is sent to Gemini for transcription; it acts only if it hears "Vennela"
  // (or within 8 seconds after she speaks, so you can reply without repeating her name).
  const AUTO = { on: false, ctx: null, stream: null, src: null, node: null, mute: null,
                 pre: [], buf: [], inSp: false, quiet: 0, voiced: 0, total: 0, floor: 0.008, mutedUntil: 0 };

  function blocksToWavB64(blocks, sr) {
    let n = 0; for (const b of blocks) n += b.length;
    const all = new Float32Array(n); let o = 0; for (const b of blocks) { all.set(b, o); o += b.length; }
    const ratio = sr / 16000, outLen = Math.floor(n / ratio);
    const pcm = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const a = Math.floor(i * ratio), z = Math.min(n, Math.floor((i + 1) * ratio));
      let sum = 0, c = 0; for (let j = a; j < z; j++) { sum += all[j]; c++; }
      const v = Math.max(-1, Math.min(1, c ? sum / c : 0));
      pcm[i] = v < 0 ? v * 32768 : v * 32767;
    }
    const buf = new ArrayBuffer(44 + pcm.length * 2), dv = new DataView(buf);
    const w = (p, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(p + i, t.charCodeAt(i)); };
    w(0, "RIFF"); dv.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, 16000, true); dv.setUint32(28, 32000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    w(36, "data"); dv.setUint32(40, pcm.length * 2, true);
    new Int16Array(buf, 44).set(pcm);
    let bin = ""; const u8 = new Uint8Array(buf);
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return { b64: btoa(bin), seconds: pcm.length / 16000 };
  }

  async function autoTranscribe(b64) {
    const key = $("apiKey").value.trim();
    if (!key) return "";
    const B = window.VENNELA.Brain;
    const model = (B.getLastModel && B.getLastModel()) || B.DEFAULT_MODELS[0];
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [
          { text: "Transcribe this audio exactly as spoken, in the original language (English, Telugu, or a mix). Output only the spoken words. If there is no clear human speech, output nothing." },
          { inlineData: { mimeType: "audio/wav", data: b64 } }] }],
        generationConfig: { temperature: 0 }
      })
    });
    if (!res.ok) {
      if (res.status === 429) { S.txOffUntil = Date.now() + 20000; logTool("AUTO MIC", "Gemini rate limit hit. Pausing 20s."); }
      else logTool("AUTO MIC", "Transcribe error HTTP " + res.status);
      return "";
    }
    const j = await res.json();
    return (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join(" ").trim();
  }

  async function autoHandle(blocks, sr) {
    if (Date.now() < (S.txOffUntil || 0)) return;
    const { b64, seconds } = blocksToWavB64(blocks, sr);
    if (seconds < 0.4) return;
    if (VP.lock && VP.print) {
      const v = voiceVec(resample16k(blocks, sr));
      if (!v) return;
      const d = vpDist(v, VP.print), ok = d <= VP.print.thr;
      logTool("VOICE LOCK", `${ok ? "matched you" : "ignored another voice"} (score ${d.toFixed(2)}, limit ${VP.print.thr.toFixed(2)})`);
      if (!ok) { setStatus("listening", "AUTO // SAY VENNELA"); return; }
    }
    setStatus("listening", "AUTO // PROCESSING...");
    let sp = "";
    try { sp = await autoTranscribe(b64); } catch (e) { logTool("AUTO MIC", e.message || "Network error"); return; }
    sp = sp.replace(/^[\s"'\u201c\u201d]+|[\s"'\u201c\u201d]+$/g, "").trim();
    if (sp.length < 2 || /^[\[(]?\s*(no (clear )?(human )?speech|silence|inaudible)/i.test(sp)) return;
    if (S.busy || S.speaking) return;
    const inConvo = Date.now() < (S.convoUntil || 0);
    if (!WAKE_TEST.test(sp)) { if (inConvo) send(sp); return; }
    const cmd = sp.replace(WAKE_STRIP, "").trim();
    cmd ? send(cmd) : speak(ACKS[Math.floor(Math.random() * ACKS.length)]);
  }

  function autoFrame(e) {
    const x = e.inputBuffer.getChannelData(0), sr = AUTO.ctx.sampleRate;
    const block = new Float32Array(x);
    { let s0 = 0; for (let i = 0; i < block.length; i++) s0 += block[i] * block[i]; window.VENNELA_LEVEL = Math.min(1, Math.sqrt(s0 / block.length) * 9); }  // drives the globe
    if (S.busy || S.speaking || speechSynthesis?.speaking || Date.now() < AUTO.mutedUntil || (!S.wake && !VP.enrolling)) {
      AUTO.buf = []; AUTO.pre = []; AUTO.inSp = false; AUTO.quiet = AUTO.voiced = AUTO.total = 0; return;
    }
    let sum = 0; for (let i = 0; i < block.length; i++) sum += block[i] * block[i];
    const rms = Math.sqrt(sum / block.length), ms = block.length / sr * 1000;
    const thr = Math.max(0.02, AUTO.floor * 3.5);
    if (rms > thr) {
      if (!AUTO.inSp) { AUTO.inSp = true; AUTO.buf = AUTO.pre.slice(); AUTO.quiet = AUTO.voiced = AUTO.total = 0; setStatus("listening", "AUTO // HEARING YOU..."); }
      AUTO.buf.push(block); AUTO.quiet = 0; AUTO.voiced += ms; AUTO.total += ms;
    } else if (AUTO.inSp) {
      AUTO.buf.push(block); AUTO.quiet += ms; AUTO.total += ms;
    } else {
      AUTO.floor = AUTO.floor * 0.95 + rms * 0.05;
      AUTO.pre.push(block); if (AUTO.pre.length > 4) AUTO.pre.shift();
    }
    if (AUTO.inSp && (AUTO.quiet >= 900 || AUTO.total >= 15000)) {
      const blocks = AUTO.buf, voiced = AUTO.voiced;
      AUTO.buf = []; AUTO.pre = []; AUTO.inSp = false; AUTO.quiet = AUTO.voiced = AUTO.total = 0;
      if (VP.enrolling) vpEnrollSample(blocks, sr, voiced);
      else if (voiced >= 350) autoHandle(blocks, sr);
      else setStatus("listening", "AUTO // SAY VENNELA");
    }
  }

  async function autoStart() {
    if (AUTO.on) return;
    try {
      AUTO.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e) {
      S.wake = false; $("wakeBtn").textContent = "AUTO: OFF"; $("wakeBtn").classList.remove("on");
      appendMsg("VENNELA", "I can't open the microphone. Allow mic access for this page in Chrome's site settings, then turn AUTO on again.");
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    AUTO.ctx = new AC(); try { await AUTO.ctx.resume(); } catch {}
    AUTO.src = AUTO.ctx.createMediaStreamSource(AUTO.stream);
    AUTO.node = AUTO.ctx.createScriptProcessor(4096, 1, 1);
    AUTO.mute = AUTO.ctx.createGain(); AUTO.mute.gain.value = 0;
    AUTO.src.connect(AUTO.node); AUTO.node.connect(AUTO.mute); AUTO.mute.connect(AUTO.ctx.destination);
    AUTO.node.onaudioprocess = autoFrame;
    AUTO.buf = []; AUTO.pre = []; AUTO.inSp = false; AUTO.floor = 0.008;
    AUTO.on = true;
    setStatus("listening", "AUTO // SAY VENNELA");
  }
  function autoStop() {
    if (!AUTO.on && !AUTO.stream) return;
    AUTO.on = false; VP.enrolling = null;
    try { AUTO.node && (AUTO.node.onaudioprocess = null); AUTO.src?.disconnect(); AUTO.node?.disconnect(); AUTO.mute?.disconnect(); } catch {}
    try { AUTO.stream?.getTracks().forEach((t) => t.stop()); } catch {}
    try { AUTO.ctx?.close(); } catch {}
    AUTO.stream = AUTO.ctx = AUTO.src = AUTO.node = AUTO.mute = null;
    if (S.mode === "listening") setStatus("idle");
  }
  // keep the AUTO label steady whenever nothing else is happening
  setInterval(() => { if (AUTO.on && !AUTO.inSp && !S.busy && !S.speaking && S.mode === "idle") setStatus("listening", "AUTO // SAY VENNELA"); }, 1000);


  // ---- Voice lock: on-device voiceprint (MFCC statistics). Runs BEFORE anything is sent to Gemini. ----
  const VP_KEY = "VENNELA_VP2", VP_NEED = 5;
  const VP = { print: null, lock: localStorage.getItem("VENNELA_LOCK") !== "off", enrolling: null };
  try { VP.print = JSON.parse(localStorage.getItem(VP_KEY) || "null"); } catch {}

  function resample16k(blocks, sr) {
    let n = 0; for (const b of blocks) n += b.length;
    const all = new Float32Array(n); let o = 0; for (const b of blocks) { all.set(b, o); o += b.length; }
    const ratio = sr / 16000, len = Math.floor(n / ratio), out = new Float32Array(len);
    for (let i = 0; i < len; i++) { const a = Math.floor(i * ratio), z = Math.min(n, Math.floor((i + 1) * ratio)); let sum = 0, c = 0; for (let j = a; j < z; j++) { sum += all[j]; c++; } out[i] = c ? sum / c : 0; }
    return out;
  }
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  const MEL = (() => {
    const N = 512, nf = 26, mel = (f) => 2595 * Math.log10(1 + f / 700), inv = (m) => 700 * (Math.pow(10, m / 2595) - 1);
    const pts = []; for (let i = 0; i < nf + 2; i++) pts.push(inv(mel(100) + (mel(7000) - mel(100)) * i / (nf + 1)));
    const bins = pts.map((f) => Math.floor((N + 1) * f / 16000)), fb = [];
    for (let m = 1; m <= nf; m++) {
      const row = new Float32Array(N / 2 + 1);
      for (let k = bins[m - 1]; k < bins[m]; k++) row[k] = (k - bins[m - 1]) / Math.max(1, bins[m] - bins[m - 1]);
      for (let k = bins[m]; k < bins[m + 1]; k++) row[k] = (bins[m + 1] - k) / Math.max(1, bins[m + 1] - bins[m]);
      fb.push(row);
    }
    return fb;
  })();
  // 24-number voice signature: mean + spread of 12 MFCCs over the louder (voiced) frames
  function voiceVec(x) {
    const FL = 400, HOP = 160, N = 512, win = new Float32Array(FL);
    for (let i = 0; i < FL; i++) win[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (FL - 1));
    const starts = [], en = [];
    for (let s = 0; s + FL <= x.length; s += HOP) { let e = 0; for (let i = 0; i < FL; i += 4) e += x[s + i] * x[s + i]; starts.push(s); en.push(e); }
    if (starts.length < 40) return null;
    const thr = en.slice().sort((a, b) => a - b)[Math.floor(en.length * 0.4)];
    const re = new Float32Array(N), im = new Float32Array(N), feats = [];
    for (let f = 0; f < starts.length; f++) {
      if (en[f] <= thr) continue;
      const s = starts[f]; re.fill(0); im.fill(0);
      for (let i = 0; i < FL; i++) re[i] = (x[s + i] - (i ? 0.97 * x[s + i - 1] : 0)) * win[i];
      fft(re, im);
      const pw = new Float32Array(N / 2 + 1); for (let k = 0; k <= N / 2; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
      const lm = MEL.map((row) => { let a = 0; for (let k = 0; k < row.length; k++) if (row[k]) a += row[k] * pw[k]; return Math.log(a + 1e-9); });
      const c = []; for (let k = 1; k <= 12; k++) { let a = 0; for (let m = 0; m < 26; m++) a += lm[m] * Math.cos(Math.PI * k * (m + 0.5) / 26); c.push(a); }
      feats.push(c);
    }
    if (feats.length < 30) return null;
    const mu = [], sd = [];
    for (let d = 0; d < 12; d++) { let m = 0; for (const c of feats) m += c[d]; m /= feats.length; let v = 0; for (const c of feats) v += (c[d] - m) * (c[d] - m); mu.push(m); sd.push(Math.sqrt(v / feats.length)); }
    return mu.concat(sd);
  }
  function vpBuild(vs) {
    const n = vs.length, D = vs[0].length, mu = new Array(D).fill(0);
    for (const v of vs) for (let i = 0; i < D; i++) mu[i] += v[i] / n;
    const sd = mu.map((m, i) => Math.sqrt(vs.reduce((a, v) => a + (v[i] - m) * (v[i] - m), 0) / Math.max(1, n - 1)));
    const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    const f1 = 0.5 * med(sd.slice(0, 12)), f2 = 0.5 * med(sd.slice(12));
    const s = sd.map((v, i) => Math.max(v, i < 12 ? f1 : f2, 1e-3));
    const dist = (v, m) => Math.sqrt(v.reduce((a, x, i) => a + ((x - m[i]) / s[i]) * ((x - m[i]) / s[i]), 0) / D);
    const loo = vs.map((v, j) => { const m = new Array(D).fill(0); vs.forEach((w, k) => { if (k !== j) for (let i = 0; i < D; i++) m[i] += w[i] / (n - 1); }); return dist(v, m); });
    const lm = loo.reduce((a, b) => a + b, 0) / n, ls = Math.sqrt(loo.reduce((a, b) => a + (b - lm) * (b - lm), 0) / n);
    return { mu, s, thr: Math.max(lm + 3 * ls, Math.max.apply(null, loo) * 1.5, 1.4), n };
  }
  function vpDist(v, p) { let a = 0; for (let i = 0; i < v.length; i++) a += ((v[i] - p.mu[i]) / p.s[i]) * ((v[i] - p.mu[i]) / p.s[i]); return Math.sqrt(a / v.length); }

  function vpUI() {
    $("voiceLockBtn").textContent = !VP.print ? "VOICE LOCK: NO PRINT" : VP.lock ? "VOICE LOCK: ON" : "VOICE LOCK: OFF";
    $("enrollVoiceBtn").textContent = VP.print ? "RE-ENROLL MY VOICE" : "ENROLL MY VOICE";
  }
  function vpEnrollSample(blocks, sr, voicedMs) {
    const E = VP.enrolling; if (!E) return;
    const v = voicedMs >= 1200 ? voiceVec(resample16k(blocks, sr)) : null;
    if (!v) { setStatus("listening", `ENROLL // SAY A FULL SENTENCE (${E.vs.length}/${VP_NEED})`); return; }
    E.vs.push(v);
    if (E.vs.length < VP_NEED) { setStatus("listening", `ENROLL // ${E.vs.length}/${VP_NEED} OK. NEXT SENTENCE`); return; }
    VP.print = vpBuild(E.vs); VP.enrolling = null; VP.lock = true;
    try { localStorage.setItem(VP_KEY, JSON.stringify(VP.print)); localStorage.setItem("VENNELA_LOCK", "on"); } catch {}
    vpUI(); if (!S.wake) autoStop();
    const m = "Got your voice, Naveen. Voice lock is on, so I'll ignore other voices and background talk.";
    appendMsg("VENNELA", m); speak(m);
  }
  $("enrollVoiceBtn").onclick = async () => {
    if (VP.enrolling) { VP.enrolling = null; if (!S.wake) autoStop(); setStatus("idle"); appendMsg("VENNELA", "Enrollment cancelled."); return; }
    await autoStart(); if (!AUTO.on) return;
    VP.enrolling = { vs: [] };
    appendMsg("VENNELA", `Voice enrollment: say ${VP_NEED} different sentences in your normal voice, pausing about a second between them. Use a quiet room. Tap ENROLL again to cancel.`);
    setStatus("listening", `ENROLL // 0/${VP_NEED}. SPEAK A SENTENCE`);
  };
  $("voiceLockBtn").onclick = () => {
    if (!VP.print) { appendMsg("VENNELA", "Enroll your voice first, then I can lock onto it."); return; }
    VP.lock = !VP.lock; try { localStorage.setItem("VENNELA_LOCK", VP.lock ? "on" : "off"); } catch {} vpUI();
  };
  $("clearVoiceBtn").onclick = () => { VP.print = null; try { localStorage.removeItem(VP_KEY); } catch {} vpUI(); appendMsg("VENNELA", "Your voice print is forgotten."); };
  vpUI();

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
      if (USE_CLAP_GUARD) window.VENNELA.Guard?.startClapListener(onClapDetected);
      S.recFails = 0;
      if (USE_AUTO_ENGINE) autoStart();
      if (S.muted) { if (!USE_AUTO_ENGINE) listen(true); }
      else speak("Wake word mode active. Say my name whenever you need me.");
    } else {
      window.VENNELA.Guard?.stopClapListener();
      killRec(); autoStop();
      if (S.mode === "listening") setStatus("idle");
    }
  };
  $("sendBtn").onclick = () => send();
  $("prompt").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } };
  const tapToTalk = () => {
    if (AUTO.on) { S.convoUntil = Date.now() + 10000; beep(820, 0.05); setStatus("listening", "AUTO // GO AHEAD, I'M LISTENING"); return; }
    listen(false);
  };
  $("micBtn").onclick = tapToTalk;
  $("neuralCore").onclick = () => { if (S.speaking) { stopSpeaking(); return; } tapToTalk(); };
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

})();
    
    
  
