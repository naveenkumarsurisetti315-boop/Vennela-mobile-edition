(() => {
  "use strict";

  const K = {
    API: "VENNELA_API_V6",
    MEM: "VENNELA_MEM_V6",
    TSK: "VENNELA_TSK_V6",
    NTS: "VENNELA_NTS_V6",
    HIS: "VENNELA_HIS_V6",
    SUM: "VENNELA_SUM_V6"
  };
  const MOODS = ["playful", "focus", "comfort"];
  const $ = (id) => document.getElementById(id);
  const VM = typeof VennelaMemory !== "undefined" ? VennelaMemory : null;

  const loadArr = (k) => { try { const a = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
  const saveArr = (k, a) => { try { localStorage.setItem(k, JSON.stringify(a)); } catch {} };

  const loadMergedMemory = () => {
    const merged = [...loadArr(K.MEM)];
    if (VM) {
      for (const f of VM.getFacts()) {
        const clean = String(f || "").trim();
        if (clean && !merged.some((m) => m.toLowerCase() === clean.toLowerCase())) merged.push(clean);
      }
      try { VM.importBackup(JSON.stringify({ facts: merged })); } catch {}
    }
    saveArr(K.MEM, merged);
    return merged;
  };

  const loadSavedHistory = () => {
    const raw = VM ? VM.getHistory() : loadArr(K.HIS);
    return Array.isArray(raw) ? raw.filter((h) => h && h.role && Array.isArray(h.parts)) : [];
  };

  const loadSavedSummary = () => { try { return localStorage.getItem(K.SUM) || ""; } catch { return ""; } };
  const saveSummary = (s) => { try { localStorage.setItem(K.SUM, s || ""); } catch {} };

  const S = {
    mode: "idle", proto: "NORMAL", muted: false, wake: false, busy: false, abort: null,
    history: loadSavedHistory(), summary: loadSavedSummary(), img: null, cam: null, rec: null, actx: null,
    model: "", ms: 0, bat: "N/A", timers: [],
    memory: loadMergedMemory(), tasks: loadArr(K.TSK), notes: loadArr(K.NTS)
  };
  let resizeCore = () => {};

  function syncMemoryStores() {
    saveArr(K.MEM, S.memory);
    if (VM) { try { VM.importBackup(JSON.stringify({ facts: S.memory })); } catch {} }
  }

  function persistTurn(userText, modelText) {
    const u = userText || "[Image attached]";
    const m = modelText || "Done.";
    if (VM) {
      VM.addToHistory("user", u);
      VM.addToHistory("model", m);
    } else {
      const h = loadArr(K.HIS);
      h.push({ role: "user", parts: [{ text: u }] }, { role: "model", parts: [{ text: m }] });
      saveArr(K.HIS, h.slice(-20));
    }
    saveSummary(S.summary);
  }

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
  const renderMem = () => renderSimple("memList", "memCnt", S.memory, "No saved facts yet.", (i) => { S.memory.splice(i, 1); syncMemoryStores(); renderMem(); });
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
    saveMemory: () => { syncMemoryStores(); renderMem(); },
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
    const toRaw = window.VENNELA?.Persona?.toRawText || ((s) => s), text = String(raw || "");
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

  // Restore previous chat history into the feed on startup
  if (S.history.length) {
    S.history.forEach((h) => {
      const t = h.parts.map((p) => p.text || "").join(" ").trim();
      if (t) appendMsg(h.role === "user" ? "YOU" : "VENNELA", t, h.role === "user");
    });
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
  function speak(raw) {
    if (S.muted || !("speechSynthesis" in window)) return;
    const clean = window.VENNELA.Persona.toRawText(String(raw || "").replace(/```[\s\S]*?```/g, " Code is ready on your screen. ")).slice(0, 700);
    if (!clean) return;
    try { S.rec?.abort(); } catch {}
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    const v = pickVoice(); if (v) u.voice = v;
    u.pitch = 1.07; u.rate = 1.0;
    u.onstart = () => setStatus("speaking");
    const done = () => { if (S.mode === "speaking") setStatus("idle"); if (S.wake && !S.busy && !S.muted) setTimeout(() => S.wake && !S.busy && !speechSynthesis.speaking && listen(true), 450); };
    u.onend = done; u.onerror = done;
    speechSynthesis.speak(u);
  }
    function syncKey() {
    const k = $("apiKey").value.trim(), ok = k.length > 10;
    $("keyBtn").textContent = ok ? "KEY: ARMED" : "KEY: UNSET";
    $("keyBtn").classList.toggle("on", ok);
    $("keyMsg").textContent = ok ? "Key saved locally on this device" : "Paste your Gemini key to activate";
    if (ok) { try { localStorage.setItem(K.API, k); } catch {} window.VENNELA.Brain.resetHealth(); }
  }
  try {
    const saved = localStorage.getItem(K.API) || localStorage.getItem("VENNELA_GEMINI_API_KEY") || "";
    if (saved) $("apiKey").value = saved; else $("keyDrawer").classList.add("open");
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

    if (!apiKey) { $("keyDrawer").classList.add("open"); const m = "Tap KEY above, paste your Gemini API key, and tap SAVE & HIDE."; appendMsg("VENNELA", m); speak(m); return; }

    beep(580, 0.05);
    const snapHist = S.history.slice();
    const snapSum = S.summary;
    S.history.push({ role: "user", parts });
    if (S.history.length > 18) {
      const old = S.history.splice(0, S.history.length - 12);
      const snip = old.map((h) => `${h.role === "user" ? "N" : "V"}:${(h.parts.find((p) => p.text)?.text || "").slice(0, 60)}`).join(" | ");
      S.summary = `${S.summary ? S.summary + " | " : ""}${snip}`.slice(-700);
    }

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

      const rawOut = out.text || "";
      const cleanText = VM ? VM.processReply(rawOut) : rawOut;
      if (VM) {
        let changed = false;
        for (const f of VM.getFacts()) {
          const c = String(f || "").trim();
          if (c && !S.memory.some((m) => m.toLowerCase() === c.toLowerCase())) { S.memory.push(c); changed = true; }
        }
        if (changed) { saveArr(K.MEM, S.memory); renderMem(); }
      }

      const modelText = window.VENNELA.Persona.toRawText(cleanText) || "Done.";
      S.history.push({ role: "model", parts: [{ text: modelText }] });
      persistTurn(text, modelText);

      S.busy = false; $("sendBtn").textContent = "SEND"; setStatus("idle"); beep(860, 0.06, "triangle");
      appendMsg("VENNELA", cleanText); speak(cleanText);
    } catch (err) {
      S.history = snapHist; S.summary = snapSum;
      S.busy = false; $("sendBtn").textContent = "SEND"; setStatus("idle");
      if (err.name === "AbortError") return;
      if (err.isKey) $("keyDrawer").classList.add("open");
      const msg = `Connection issue: ${err.message || "Unknown error"}`;
      appendMsg("VENNELA", msg);
      speak(err.isKey ? "Your API key looks invalid. Please paste a fresh key." : "I could not connect right now. Check the message on screen.");
    } finally { S.abort = null; }
  }   
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function listen(wake = false) {
    if (!SR) { if (!wake) appendMsg("VENNELA", "Voice input requires Chrome."); return; }
    if (S.busy || speechSynthesis?.speaking) return;
    try { S.rec?.abort(); } catch {}
    const r = new SR(); r.lang = "en-IN"; r.interimResults = false; S.rec = r;
    setStatus("listening", wake ? "AUTO // SAY VENNELA" : "AUDIO CAPTURE // LISTENING");
    r.onresult = (e) => {
      const sp = String(e.results?.[0]?.[0]?.transcript || "").trim(); if (!sp) return;
      if (wake) {
        if (!/\bvennela\b/i.test(sp)) return;
        const cmd = sp.replace(/.*?\bvennela\b[,:\s]*/i, "").trim();
        cmd ? send(cmd) : speak("Yes Naveen, I am listening.");
      } else { $("prompt").value = sp; send(sp); }
    };
    r.onerror = () => { if (S.mode === "listening") setStatus("idle"); };
    r.onend = () => { if (S.mode === "listening") setStatus("idle"); if (S.wake && !S.busy && !speechSynthesis?.speaking) setTimeout(() => S.wake && !S.busy && listen(true), 450); };
    try { r.start(); } catch { setStatus("idle"); }
  }

  $("keyBtn").onclick = () => $("keyDrawer").classList.toggle("open");
  $("saveKeyBtn").onclick = () => { syncKey(); $("keyDrawer").classList.remove("open"); };
  $("apiKey").oninput = syncKey;
  $("moodBadge").onclick = () => { const nxt = MOODS[(MOODS.indexOf(window.VENNELA.Persona.mood) + 1) % MOODS.length]; window.VENNELA.Persona.setMood(nxt); setMoodUI(nxt); beep(720, 0.05); };
  $("wakeBtn").onclick = () => { S.wake = !S.wake; $("wakeBtn").textContent = S.wake ? "AUTO: ON" : "AUTO: OFF"; $("wakeBtn").classList.toggle("on", S.wake); if (S.wake) listen(true); else { try { S.rec?.abort(); } catch {} if (S.mode === "listening") setStatus("idle"); } };
  $("sendBtn").onclick = () => send();
  $("prompt").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } };
  $("micBtn").onclick = () => listen(false);
  $("neuralCore").onclick = () => listen(false);
  $("voiceBtn").onclick = () => speak("Hi Naveen, I am Vennela. All five fresh modules are online.");
  $("muteBtn").onclick = () => { S.muted = !S.muted; if (S.muted) speechSynthesis?.cancel(); $("muteBtn").textContent = S.muted ? "UNMUTE" : "MUTE"; if (S.muted && S.mode === "speaking") setStatus("idle"); };
  $("clrBtn").onclick = () => {
    S.history = []; S.summary = "";
    if (VM) VM.clearHistory();
    try { localStorage.removeItem(K.HIS); localStorage.removeItem(K.SUM); } catch {}
    $("feed").textContent = "";
    appendMsg("VENNELA", "Chat cleared. Your saved memories, tasks, and notes are safe.");
  };
  if ("speechSynthesis" in window) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = pickVoice; }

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
