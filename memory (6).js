const VennelaMemory = (() => {
  const KEYS = {
    FACTS: "vennela_long_term_facts",
    HISTORY: "vennela_chat_history"
  };

  const MAX_HISTORY = 20;

  function safeRead(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch {
      return fallback;
    }
  }

  function getFacts() {
    return safeRead(KEYS.FACTS, []);
  }

  function saveFact(fact) {
    const clean = fact.trim();
    if (!clean) return;
    const facts = getFacts();
    const exists = facts.some((f) => f.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      facts.push(clean);
      localStorage.setItem(KEYS.FACTS, JSON.stringify(facts));
    }
  }

  function deleteFact(index) {
    const facts = getFacts();
    facts.splice(index, 1);
    localStorage.setItem(KEYS.FACTS, JSON.stringify(facts));
  }

  function getHistory() {
    return safeRead(KEYS.HISTORY, []);
  }

  function addToHistory(role, text) {
    const history = getHistory();
    history.push({ role, parts: [{ text }] });
    localStorage.setItem(KEYS.HISTORY, JSON.stringify(history.slice(-MAX_HISTORY)));
  }

  function clearHistory() {
    localStorage.removeItem(KEYS.HISTORY);
  }

  function buildSystemPrompt(basePrompt = "You are Vennela, a personal AI assistant.") {
    const facts = getFacts();
    const memoryBlock = facts.length
      ? facts.map((f, i) => `${i + 1}. ${f}`).join("\n")
      : "No saved memories yet.";

    return `${basePrompt}

Permanent Memory:
${memoryBlock}

MEMORY RULE: When the user shares an important personal fact, preference, or asks you to remember something, add [REMEMBER: short clear fact] at the very end of your reply. Only save genuinely useful long-term info.`;
  }

  function processReply(rawReply) {
    const regex = /\[REMEMBER:\s*([^\]]+)\]/gi;
    let match;
    while ((match = regex.exec(rawReply)) !== null) {
      saveFact(match[1]);
    }
    return rawReply.replace(regex, "").trim();
  }

  function exportBackup() {
    const data = { facts: getFacts(), history: getHistory() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "vennela-memory.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importBackup(jsonText) {
    const data = JSON.parse(jsonText);
    if (Array.isArray(data.facts)) {
      localStorage.setItem(KEYS.FACTS, JSON.stringify(data.facts));
    }
    if (Array.isArray(data.history)) {
      localStorage.setItem(KEYS.HISTORY, JSON.stringify(data.history));
    }
  }

  return {
    getFacts,
    saveFact,
    deleteFact,
    getHistory,
    addToHistory,
    clearHistory,
    buildSystemPrompt,
    processReply,
    exportBackup,
    importBackup
  };
})();
(() => {
  const K_MEM = "VENNELA_MEM_V6", K_HIS = "VENNELA_HIS_V6", K_SUM = "VENNELA_SUM_V6";
  const K_VMF = "vennela_long_term_facts", K_VMH = "vennela_chat_history";
  const readArr = (k) => { try { const a = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
  const readStr = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
  const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const dedupe = (arr) => {
    const out = [];
    for (const f of arr) {
      const c = String(f || "").trim();
      if (c && !out.some((x) => x.toLowerCase() === c.toLowerCase())) out.push(c);
    }
    return out;
  };
  const getFacts = () => dedupe([...readArr(K_MEM), ...readArr(K_VMF)]);
  const getHist = () => {
    const vm = readArr(K_VMH);
    return (vm.length ? vm : readArr(K_HIS)).filter((h) => h && h.role && Array.isArray(h.parts));
  };
  const addFact = (raw) => {
    const clean = String(raw || "").trim();
    if (!clean) return "empty";
    const facts = getFacts();
    if (facts.some((x) => x.toLowerCase() === clean.toLowerCase())) return "dup";
    facts.push(clean);
    writeJSON(K_MEM, facts); writeJSON(K_VMF, facts);
    return "ok";
  };
  const delFact = (fact) => {
    const next = getFacts().filter((x) => x.toLowerCase() !== fact.toLowerCase());
    for (const row of document.querySelectorAll("#memList .litem")) {
      const sp = row.querySelector("span"), bt = row.querySelector("button");
      if (sp && bt && sp.textContent.replace(/^\d+\.\s*/, "").trim().toLowerCase() === fact.toLowerCase()) { bt.click(); break; }
    }
    writeJSON(K_MEM, next); writeJSON(K_VMF, next);
  };
  const el = (tag, css, text) => {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text !== undefined) e.textContent = text;
    if (tag === "button") e.type = "button";
    return e;
  };
  function init() {
    if (document.getElementById("savedMemBtn")) return;
    const btn = el("button", "", "SAVED"); btn.id = "savedMemBtn";
    const clr = document.getElementById("clrBtn");
    if (clr && clr.parentNode) {
      btn.className = (clr.className || "pill").replace(/\b(red|danger|on)\b/g, "").trim() || "pill";
      clr.parentNode.insertBefore(btn, clr);
    } else {
      btn.style.cssText = "position:fixed;top:12px;right:12px;z-index:9998;background:#1a1209;color:#ffd27d;border:1px solid #ff9614;border-radius:8px;padding:6px 10px;font-weight:600;cursor:pointer;";
      document.body.appendChild(btn);
    }
    const modal = el("div", "display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.82);align-items:center;justify-content:center;padding:14px;");
    const box = el("div", "width:100%;max-width:440px;max-height:82vh;display:flex;flex-direction:column;background:#110d08;color:#f7e9d0;border:1px solid #ff9614;border-radius:12px;overflow:hidden;font-family:system-ui,sans-serif;");
    const head = el("div", "display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(255,150,20,0.35);background:#1a1209;");
    const title = el("strong", "color:#ffd27d;font-size:14px;", "SAVED MEMORIES");
    const cls = el("button", "background:transparent;color:#ffd27d;border:1px solid rgba(255,150,20,0.5);border-radius:6px;padding:4px 8px;font-size:12px;cursor:pointer;", "CLOSE");
    head.append(title, cls);
    const tabs = el("div", "display:flex;gap:6px;padding:10px 14px;border-bottom:1px solid rgba(255,150,20,0.2);");
    const tabCss = "flex:1;padding:6px 8px;border-radius:6px;border:1px solid rgba(255,150,20,0.4);font-size:12px;font-weight:600;cursor:pointer;";
    const tFacts = el("button", tabCss, "Facts (0)"), tChat = el("button", tabCss, "Saved Chat (0)");
    tabs.append(tFacts, tChat);
    const addBar = el("div", "display:flex;gap:6px;padding:10px 14px 0;");
    const addInp = el("input", "flex:1;min-width:0;padding:7px 10px;border-radius:6px;border:1px solid rgba(255,150,20,0.45);background:#1b140c;color:#f7e9d0;font-size:12.5px;outline:none;");
    addInp.type = "text"; addInp.placeholder = "Add a permanent fact...";
    const addBtn = el("button", "padding:7px 12px;border-radius:6px;border:1px solid #ff9614;background:#ff9614;color:#110d08;font-size:12px;font-weight:700;cursor:pointer;", "ADD");
    addBar.append(addInp, addBtn);
    const note = el("div", "display:none;padding:6px 14px 0;font-size:11.5px;color:#ffd27d;");
    const setNote = (msg, err = false) => { note.textContent = msg; note.style.color = err ? "#ff9e9e" : "#ffd27d"; note.style.display = msg ? "block" : "none"; };
    const body = el("div", "padding:12px 14px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;");
    const foot = el("div", "display:flex;gap:6px;padding:10px 14px;border-top:1px solid rgba(255,150,20,0.25);background:#161008;");
    const exp = el("button", "flex:1;padding:8px 6px;border-radius:6px;border:1px solid #ff9614;background:#2a1b08;color:#ffd27d;font-size:11.5px;font-weight:600;cursor:pointer;", "EXPORT");
    const imp = el("button", "flex:1;padding:8px 6px;border-radius:6px;border:1px solid #ff9614;background:#1c140b;color:#ffd27d;font-size:11.5px;font-weight:600;cursor:pointer;", "IMPORT");
    const fileInp = el("input", "display:none;"); fileInp.type = "file"; fileInp.accept = ".json,application/json";
    foot.append(exp, imp, fileInp);
    const opsTab = document.querySelector('.tab-btn[data-tab="ops"]');
    if (opsTab) {
      const goOps = el("button", "flex:1;padding:8px 6px;border-radius:6px;border:1px solid rgba(255,150,20,0.45);background:transparent;color:#f7e9d0;font-size:11.5px;cursor:pointer;", "OPS TAB");
      goOps.onclick = () => { modal.style.display = "none"; opsTab.click(); };
      foot.append(goOps);
    }
    box.append(head, tabs, addBar, note, body, foot); modal.appendChild(box); document.body.appendChild(modal);
    let active = "facts";
    function render() {
      const facts = getFacts(), hist = getHist(), sum = readStr(K_SUM);
      tFacts.textContent = `Facts (${facts.length})`; tChat.textContent = `Saved Chat (${hist.length})`;
      tFacts.style.background = active === "facts" ? "#ff9614" : "#1c140b"; tFacts.style.color = active === "facts" ? "#110d08" : "#f7e9d0";
      tChat.style.background = active === "chat" ? "#ff9614" : "#1c140b"; tChat.style.color = active === "chat" ? "#110d08" : "#f7e9d0";
      addBar.style.display = active === "facts" ? "flex" : "none";
      body.textContent = "";
      if (active === "facts") {
        if (!facts.length) { body.appendChild(el("div", "color:#b9a487;font-size:13px;", "No saved facts yet.")); return; }
        facts.forEach((f, i) => {
          const row = el("div", "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;background:#1b140c;border:1px solid rgba(255,150,20,0.22);font-size:13px;");
          const sp = el("span", "word-break:break-word;", `${i + 1}. ${f}`);
          const d = el("button", "background:#4d1515;color:#ffb4b4;border:1px solid #a83232;border-radius:5px;padding:3px 8px;font-size:11px;cursor:pointer;flex-shrink:0;", "X");
          d.onclick = () => { delFact(f); setNote("Fact deleted."); render(); };
          row.append(sp, d); body.appendChild(row);
        });
      } else {
        if (sum) body.appendChild(el("div", "padding:8px 10px;border-radius:8px;background:#24190c;border:1px dashed rgba(255,170,60,0.45);font-size:12px;color:#ffd27d;word-break:break-word;", `Summary: ${sum}`));
        if (!hist.length) { body.appendChild(el("div", "color:#b9a487;font-size:13px;", "No saved chat history yet.")); return; }
        hist.forEach((h) => {
          const txt = h.parts.map((p) => p.text || "").join(" ").trim() || "[Attachment]";
          const row = el("div", `padding:8px 10px;border-radius:8px;font-size:12.5px;word-break:break-word;background:${h.role === "user" ? "#261c10" : "#15110c"};border:1px solid rgba(255,150,20,0.2);`);
          row.append(el("div", "font-size:10px;font-weight:700;color:#ffaa3c;margin-bottom:2px;", h.role === "user" ? "YOU" : "VENNELA"), el("div", "", txt));
          body.appendChild(row);
        });
      }
    }
    const handleAdd = () => {
      const res = addFact(addInp.value);
      if (res === "empty") return;
      if (res === "dup") { setNote("That fact is already saved.", true); return; }
      addInp.value = ""; setNote("Fact saved! Refresh page to use it in the active chat."); render();
    };
    addBtn.onclick = handleAdd;
    addInp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); handleAdd(); } };
    btn.onclick = () => { setNote(""); render(); modal.style.display = "flex"; };
    cls.onclick = () => { modal.style.display = "none"; };
    modal.onclick = (e) => { if (e.target === modal) modal.style.display = "none"; };
    tFacts.onclick = () => { active = "facts"; setNote(""); render(); };
    tChat.onclick = () => { active = "chat"; setNote(""); render(); };
    exp.onclick = () => {
      const data = { facts: getFacts(), history: getHist(), summary: readStr(K_SUM) };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = "vennela-memory.json"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNote("Backup downloaded.");
    };
    imp.onclick = () => fileInp.click();
    fileInp.onchange = () => {
      const f = fileInp.files?.[0]; fileInp.value = "";
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const data = JSON.parse(String(r.result || ""));
          if (!data || typeof data !== "object" || (!Array.isArray(data.facts) && !Array.isArray(data.history) && typeof data.summary !== "string")) {
            setNote("Invalid backup file format.", true); return;
          }
          if (Array.isArray(data.facts)) { const cf = dedupe(data.facts); writeJSON(K_MEM, cf); writeJSON(K_VMF, cf); }
          if (Array.isArray(data.history)) {
            const ch = data.history.filter((h) => h && (h.role === "user" || h.role === "model") && Array.isArray(h.parts)).slice(-20);
            writeJSON(K_HIS, ch); writeJSON(K_VMH, ch);
          }
          if (typeof data.summary === "string") { try { localStorage.setItem(K_SUM, data.summary); } catch {} }
          setNote("Backup imported! Reloading...");
          setTimeout(() => location.reload(), 700);
        } catch { setNote("Could not read JSON backup file.", true); }
      };
      r.readAsText(f);
    };
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();
})();

