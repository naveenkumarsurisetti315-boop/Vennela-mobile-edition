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

