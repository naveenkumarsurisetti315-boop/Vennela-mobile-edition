window.VENNELA = window.VENNELA || {};

window.VENNELA.Tools = (() => {
  const declarations = [
    {
      name: "set_mood",
      description: "Switch Vennela's mood between playful, comfort, and focus.",
      parameters: {
        type: "OBJECT",
        properties: { mood: { type: "STRING", enum: ["playful", "comfort", "focus"] } },
        required: ["mood"]
      }
    },
    {
      name: "manage_memory",
      description: "Save, list, or delete permanent facts about Naveen.",
      parameters: {
        type: "OBJECT",
        properties: {
          action: { type: "STRING", enum: ["save", "list", "delete"] },
          fact: { type: "STRING" },
          index: { type: "INTEGER" }
        },
        required: ["action"]
      }
    },
    {
      name: "manage_tasks",
      description: "Add, list, complete, or delete Naveen's tasks.",
      parameters: {
        type: "OBJECT",
        properties: {
          action: { type: "STRING", enum: ["add", "list", "complete", "delete"] },
          title: { type: "STRING" },
          index: { type: "INTEGER" }
        },
        required: ["action"]
      }
    },
    {
      name: "manage_notes",
      description: "Add, list, or delete saved HUD notes.",
      parameters: {
        type: "OBJECT",
        properties: {
          action: { type: "STRING", enum: ["add", "list", "delete"] },
          content: { type: "STRING" },
          index: { type: "INTEGER" }
        },
        required: ["action"]
      }
    },
    {
      name: "set_timer",
      description: "Start a countdown timer (1 to 86400 seconds) with voice alert.",
      parameters: {
        type: "OBJECT",
        properties: {
          seconds: { type: "INTEGER" },
          label: { type: "STRING" }
        },
        required: ["seconds", "label"]
      }
    },
    {
      name: "calculate",
      description: "Evaluate arithmetic/scientific expressions (+,-,*,/,%,^,(),pi,e,sin,cos,tan,sqrt,abs,log,ln).",
      parameters: {
        type: "OBJECT",
        properties: { expression: { type: "STRING" } },
        required: ["expression"]
      }
    },
    {
      name: "set_protocol",
      description: "Switch HUD visual protocol: NORMAL, STEALTH, or ALERT.",
      parameters: {
        type: "OBJECT",
        properties: { protocol: { type: "STRING", enum: ["NORMAL", "STEALTH", "ALERT"] } },
        required: ["protocol"]
      }
    },
    {
      name: "get_telemetry",
      description: "Return live time, network, battery, active model, timers, tasks, notes, and memory count."
    }
  ];

  function safeMath(raw) {
    const s = String(raw || "").trim();
    if (!s || s.length > 180) throw new Error("Invalid expression.");
    const toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        let n = "", dots = 0;
        while (i < s.length && /[0-9.]/.test(s[i])) {
          if (s[i] === "." && ++dots > 1) throw new Error("Bad number.");
          n += s[i++];
        }
        toks.push({ t: "n", v: parseFloat(n) });
        continue;
      }
      if (/[a-zA-Z]/.test(c)) {
        let id = "";
        while (i < s.length && /[a-zA-Z]/.test(s[i])) id += s[i++];
        toks.push({ t: "i", v: id.toLowerCase() });
        continue;
      }
      if ("+-*/%^()".includes(c)) { toks.push({ t: "o", v: c }); i++; continue; }
      throw new Error(`Invalid character '${c}'`);
    }
    let p = 0;
    const pk = () => toks[p], nx = () => toks[p++];
    const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, log: Math.log10, ln: Math.log, floor: Math.floor, ceil: Math.ceil, round: Math.round };
    const add = () => { let l = mul(); while (pk()?.v === "+" || pk()?.v === "-") { const o = nx().v, r = mul(); l = o === "+" ? l + r : l - r; } return l; };
    const mul = () => { let l = una(); while ("*/%".includes(pk()?.v)) { const o = nx().v, r = una(); if ((o === "/" || o === "%") && r === 0) throw new Error("Divide by zero."); l = o === "*" ? l * r : o === "/" ? l / r : l % r; } return l; };
    const una = () => (pk()?.v === "+" || pk()?.v === "-") ? (nx().v === "-" ? -una() : una()) : pow();
    const pow = () => { const b = pri(); return pk()?.v === "^" ? (nx(), Math.pow(b, una())) : b; };
    const pri = () => {
      const k = pk(); if (!k) throw new Error("Incomplete expression.");
      if (k.t === "n") { nx(); return k.v; }
      if (k.t === "i") {
        nx();
        if (k.v === "pi") return Math.PI;
        if (k.v === "e") return Math.E;
        if (!FN[k.v]) throw new Error(`Unknown '${k.v}'`);
        if (nx()?.v !== "(") throw new Error("Expected '('");
        const v = add();
        if (nx()?.v !== ")") throw new Error("Expected ')'");
        return FN[k.v](v);
      }
      if (k.v === "(") { nx(); const v = add(); if (nx()?.v !== ")") throw new Error("Unmatched '('"); return v; }
      throw new Error(`Unexpected '${k.v}'`);
    };
    const out = add();
    if (p !== toks.length || !Number.isFinite(out)) throw new Error("Math error.");
    return Number(out.toPrecision(12));
  }

  function needsTools(text) {
    const s = String(text || "");
    return (
      /\b(mood|playful|comfort|focus|remember|memory|memories|forget|task|tasks|todo|complete|done|note|notes|timer|alarm|countdown|remind|time|date|clock|battery|telemetry|status|protocol|stealth|alert|normal|calc|calculate|sqrt|sin|cos|tan)\b/i.test(s) ||
      /\d+\s*[+\-*/^%]\s*\d+/.test(s)
    );
  }

  function execute(name, a = {}, ctx) {
    const S = ctx.state;
    if (name === "set_mood") {
      const m = window.VENNELA.Persona.setMood(a.mood);
      ctx.setMoodUI(m);
      return { ok: true, mood: m };
    }
    if (name === "manage_memory") {
      if (a.action === "save" && a.fact) {
        S.memory.push(String(a.fact).slice(0, 220));
        S.memory = S.memory.slice(-30);
        ctx.saveMemory();
        return { ok: true, saved: a.fact, count: S.memory.length };
      }
      if (a.action === "delete") {
        const i = Number(a.index) - 1;
        if (i >= 0 && i < S.memory.length) {
          const rm = S.memory.splice(i, 1)[0];
          ctx.saveMemory();
          return { ok: true, removed: rm };
        }
        return { ok: false, error: "Invalid index" };
      }
      return { ok: true, memory: S.memory };
    }
    if (name === "manage_tasks") {
      if (a.action === "add" && a.title) {
        S.tasks.push({ title: String(a.title).slice(0, 180), done: false });
        ctx.saveTasks();
        return { ok: true, added: a.title };
      }
      if (a.action === "complete") {
        const i = Number(a.index) - 1;
        if (i >= 0 && i < S.tasks.length) {
          S.tasks[i].done = true;
          ctx.saveTasks();
          return { ok: true, completed: S.tasks[i].title };
        }
        return { ok: false, error: "Invalid task number" };
      }
      if (a.action === "delete") {
        const i = Number(a.index) - 1;
        if (i >= 0 && i < S.tasks.length) {
          const rm = S.tasks.splice(i, 1)[0];
          ctx.saveTasks();
          return { ok: true, deleted: rm.title };
        }
        return { ok: false, error: "Invalid task number" };
      }
      return { ok: true, tasks: S.tasks };
    }
    if (name === "manage_notes") {
      if (a.action === "add" && a.content) {
        S.notes.push(String(a.content).slice(0, 260));
        ctx.saveNotes();
        return { ok: true, added: a.content };
      }
      if (a.action === "delete") {
        const i = Number(a.index) - 1;
        if (i >= 0 && i < S.notes.length) {
          const rm = S.notes.splice(i, 1)[0];
          ctx.saveNotes();
          return { ok: true, deleted: rm };
        }
        return { ok: false, error: "Invalid note number" };
      }
      return { ok: true, notes: S.notes };
    }
    if (name === "set_timer") {
      const sec = Math.max(1, Math.min(86400, parseInt(a.seconds, 10) || 0));
      const lbl = String(a.label || "Timer").slice(0, 60);
      ctx.addTimer(sec, lbl);
      return { ok: true, seconds: sec, label: lbl };
    }
    if (name === "calculate") {
      try { return { ok: true, result: safeMath(a.expression) }; }
      catch (e) { return { ok: false, error: e.message }; }
    }
    if (name === "set_protocol") {
      return { ok: true, protocol: ctx.setProtocol(a.protocol) };
    }
    if (name === "get_telemetry") {
      return { ok: true, ...ctx.getTelemetry() };
    }
    return { ok: false, error: `Unknown tool: ${name}` };
  }

  return { declarations, needsTools, execute };
})();
                           
