window.VENNELA = window.VENNELA || {};

window.VENNELA.Tools = (() => {
  const MAX_MEMORY = 150;
  const K_VMF = "vennela_long_term_facts";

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
      description: "Save (skipping duplicates), list, or delete permanent facts about Naveen.",
      parameters: {
        type: "OBJECT",
        properties: {
          action: { type: "STRING", enum: ["save", "list", "delete"] },
          fact: { type: "STRING", description: "Fact text to save, or text to match when deleting." },
          index: { type: "INTEGER", description: "1-based index from list when deleting." }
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
          index: { type: "INTEGER", description: "1-based task number from list." }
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
          index: { type: "INTEGER", description: "1-based note number from list." }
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
      name: "daily_briefing",
      description: "Briefing: today's date and time, battery, open tasks, running timers, note and memory counts."
    },
    {
      name: "get_telemetry",
      description: "Return live time, network, battery, active model, timers, tasks, notes, and memory count."
    },
    {
      name: "get_weather",
      description: "Get live current weather (temperature, feels like, humidity, wind, condition) for any city.",
      parameters: {
        type: "OBJECT",
        properties: {
          city: { type: "STRING", description: "City name (defaults to Rajahmundry if omitted)." }
        }
      }
    },
    {
      name: "roll_or_flip",
      description: "Roll a dice or toss/flip a coin.",
      parameters: {
        type: "OBJECT",
        properties: {
          mode: { type: "STRING", enum: ["dice", "coin"] },
          sides: { type: "INTEGER", description: "Number of sides for dice (default 6)." }
        },
        required: ["mode"]
      }
    },
    {
      name: "get_news",
      description: "Get latest top news headlines for India or for a specific topic.",
      parameters: {
        type: "OBJECT",
        properties: {
          topic: { type: "STRING", description: "Optional news topic like cricket, tech, Andhra Pradesh, AI, JEE." }
        }
      }
    },
    {
      name: "convert_currency",
      description: "Convert an amount between currencies using live exchange rates (e.g. USD to INR).",
      parameters: {
        type: "OBJECT",
        properties: {
          amount: { type: "NUMBER", description: "Amount to convert (default 1)." },
          from: { type: "STRING", description: "3-letter ISO currency code like USD, INR, EUR, GBP, AED, JPY." },
          to: { type: "STRING", description: "3-letter target currency code (default INR)." }
        },
        required: ["from"]
      }
    },
    {
      name: "word_meaning",
      description: "Look up the dictionary definition of an English word.",
      parameters: {
        type: "OBJECT",
        properties: {
          word: { type: "STRING", description: "Single English word to define." }
        },
        required: ["word"]
      }
    },
    {
      name: "generate_password",
      description: "Generate a strong random password and copy it to clipboard.",
      parameters: {
        type: "OBJECT",
        properties: {
          length: { type: "INTEGER", description: "Password length between 8 and 32 (default 16)." },
          symbols: { type: "BOOLEAN", description: "Include special symbols (default true)." }
        }
      }
    },
    {
      name: "web_search",
      description: "Search the web for quick info (Wikipedia summary) and optionally open Google Search.",
      parameters: {
        type: "OBJECT",
        properties: {
          query: { type: "STRING", description: "What to search for." },
          openBrowser: { type: "BOOLEAN", description: "True to also open Google Search tab." }
        },
        required: ["query"]
      }
    },
    {
      name: "open_app",
      description: "Launch a popular app or site like YouTube, WhatsApp, Instagram, Spotify, Maps, Gmail, Telegram, GitHub, Hotstar, Amazon, Flipkart, or Google.",
      parameters: {
        type: "OBJECT",
        properties: {
          app: { type: "STRING", description: "App or website name to open." }
        },
        required: ["app"]
      }
    },
    {
      name: "play_song",
      description: "Play or search a song by name on YouTube or YouTube Music.",
      parameters: {
        type: "OBJECT",
        properties: {
          song: { type: "STRING", description: "Song title and optional artist or movie name." },
          platform: { type: "STRING", enum: ["youtube", "ytmusic"], description: "Default youtube." }
        },
        required: ["song"]
      }
    },
    {
      name: "get_crypto_price",
      description: "Check live cryptocurrency price in INR and USD (Bitcoin, Ethereum, Solana, Dogecoin, etc.).",
      parameters: {
        type: "OBJECT",
        properties: {
          coin: { type: "STRING", description: "Coin name or symbol, e.g. bitcoin, BTC, ETH, SOL, DOGE." }
        },
        required: ["coin"]
      }
    }
  ];

  async function fetchJSON(url, ms = 7000) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(tid);
    }
  }

  const WMO = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Foggy", 48: "Depositing rime fog", 51: "Light drizzle", 53: "Moderate drizzle",
    55: "Dense drizzle", 61: "Light rain", 63: "Moderate rain", 65: "Heavy rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow", 80: "Rain showers",
    81: "Heavy showers", 82: "Violent showers", 95: "Thunderstorm", 96: "Thunderstorm with hail"
  };

  const APP_LINKS = {
    youtube:   { label: "YouTube",        url: "https://www.youtube.com/" },
    yt:        { label: "YouTube",        url: "https://www.youtube.com/" },
    ytmusic:   { label: "YouTube Music",  url: "https://music.youtube.com/" },
    whatsapp:  { label: "WhatsApp",       url: "https://wa.me/" },
    instagram: { label: "Instagram",      url: "https://www.instagram.com/" },
    insta:     { label: "Instagram",      url: "https://www.instagram.com/" },
    spotify:   { label: "Spotify",        url: "https://open.spotify.com/" },
    maps:      { label: "Google Maps",    url: "https://maps.google.com/" },
    gmail:     { label: "Gmail",          url: "https://mail.google.com/" },
    mail:      { label: "Gmail",          url: "https://mail.google.com/" },
    telegram:  { label: "Telegram",       url: "https://t.me/" },
    twitter:   { label: "X / Twitter",    url: "https://x.com/" },
    x:         { label: "X",              url: "https://x.com/" },
    github:    { label: "GitHub",         url: "https://github.com/" },
    chatgpt:   { label: "ChatGPT",        url: "https://chatgpt.com/" },
    hotstar:   { label: "JioHotstar",     url: "https://www.hotstar.com/" },
    jiohotstar:{ label: "JioHotstar",     url: "https://www.hotstar.com/" },
    amazon:    { label: "Amazon India",   url: "https://www.amazon.in/" },
    flipkart:  { label: "Flipkart",       url: "https://www.flipkart.com/" },
    calendar:  { label: "Google Calendar",url: "https://calendar.google.com/" },
    google:    { label: "Google",         url: "https://www.google.com/" }
  };

  const CRYPTO_MAP = {
    bitcoin: "BTC", btc: "BTC", ethereum: "ETH", eth: "ETH", solana: "SOL", sol: "SOL",
    dogecoin: "DOGE", doge: "DOGE", ripple: "XRP", xrp: "XRP", cardano: "ADA", ada: "ADA",
    litecoin: "LTC", ltc: "LTC", tether: "USDT", usdt: "USDT", polygon: "POL", matic: "POL",
    pol: "POL", toncoin: "TON", ton: "TON", bnb: "BNB", binance: "BNB", shiba: "SHIB", shib: "SHIB"
  };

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

  const normalize = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();

  function toZeroIdx(raw) {
    if (raw === undefined || raw === null || raw === "") return -1;
    const idx = Number(raw) - 1;
    return Number.isInteger(idx) ? idx : -1;
  }

  function syncFactsFromStore(S) {
    if (!Array.isArray(S.memory)) S.memory = [];
    const extra = (typeof VennelaMemory !== "undefined" && VennelaMemory.getFacts) ? VennelaMemory.getFacts() : [];
    for (const raw of extra) {
      const clean = String(raw || "").replace(/\s+/g, " ").trim();
      if (clean && !S.memory.some((m) => normalize(m) === normalize(clean))) {
        S.memory.push(clean);
      }
    }
  }

  function removeFromVennelaStore(fact) {
    try {
      const arr = JSON.parse(localStorage.getItem(K_VMF) || "[]");
      if (Array.isArray(arr)) {
        const target = normalize(fact);
        localStorage.setItem(K_VMF, JSON.stringify(arr.filter((x) => normalize(x) !== target)));
      }
    } catch {}
  }

  function needsTools(text) {
    const s = String(text || "");
    return (
      /\b(briefing|brief|agenda|morning|sitrep|mood|playful|comfort|focus|remember|memory|memories|forget|save|store|keep in mind|know about me|call me|my name|my goal|my exam|my birthday|my favorite|my favourite|prefer|i like|i love|i hate|i study|i live|task|tasks|to-?do|complete|done|note|notes|timer|alarm|countdown|remind|time|date|clock|battery|telemetry|status|protocol|stealth|alert|normal|calc|calculate|sqrt|sin|cos|tan|log|ln|weather|temperature|temp|rain|forecast|climate|dice|die|roll|coin|toss|flip|heads|tails|news|headlines|breaking|currency|convert|rupee|rupees|inr|usd|dollar|dollars|euro|eur|pound|gbp|aed|yen|meaning|define|definition|dictionary|password|passcode|search|google|wiki|wikipedia|lookup|look up|open|launch|youtube|whatsapp|instagram|insta|spotify|maps|gmail|telegram|github|hotstar|jiohotstar|amazon|flipkart|play|song|music|track|crypto|bitcoin|btc|ethereum|eth|solana|sol|dogecoin|doge|xrp|bnb|ton)\b/i.test(s) ||
      /(టైమ్|వాతావరణం|వార్తలు|అర్థం|పాట|వెతుకు|ఓపెన్|పాస్‌వర్డ్|కరెన్సీ|రూపాయి)/.test(s) ||
      /\d+\s*[+\-*/^%]\s*\d+/.test(s)
    );
  }

  async function execute(name, rawArgs, ctx) {
    const a = (rawArgs && typeof rawArgs === "object") ? rawArgs : {};
    const S = ctx.state;

    if (name === "set_mood") {
      const m = window.VENNELA.Persona.setMood(a.mood);
      ctx.setMoodUI(m);
      return { ok: true, mood: m };
    }
    if (name === "manage_memory") {
      syncFactsFromStore(S);
      if (a.action === "save") {
        const fact = String(a.fact || "").replace(/\s+/g, " ").trim().slice(0, 220);
        if (!fact) return { ok: false, error: "Empty fact" };
        const existing = S.memory.find((m) => normalize(m) === normalize(fact));
        if (existing) return { ok: true, alreadySaved: true, saved: existing, count: S.memory.length };
        S.memory.push(fact);
        if (S.memory.length > MAX_MEMORY) S.memory = S.memory.slice(-MAX_MEMORY);
        ctx.saveMemory();
        return { ok: true, saved: fact, count: S.memory.length };
      }
      if (a.action === "delete") {
        const i = toZeroIdx(a.index);
        if (i >= 0 && i < S.memory.length) {
          const rm = S.memory.splice(i, 1)[0];
          ctx.saveMemory();
          removeFromVennelaStore(rm);
          return { ok: true, removed: rm, count: S.memory.length };
        }
        const target = normalize(a.fact);
        if (target) {
          let pos = S.memory.findIndex((m) => normalize(m) === target);
          if (pos === -1 && target.length >= 3) {
            pos = S.memory.findIndex((m) => normalize(m).includes(target));
          }
          if (pos !== -1) {
            const rm = S.memory.splice(pos, 1)[0];
            ctx.saveMemory();
            removeFromVennelaStore(rm);
            return { ok: true, removed: rm, count: S.memory.length };
          }
        }
        return { ok: false, error: "Fact not found or invalid index" };
      }
      return { ok: true, memory: S.memory };
    }
    if (name === "manage_tasks") {
      if (!Array.isArray(S.tasks)) S.tasks = [];
      if (a.action === "add") {
        const title = String(a.title || "").trim().slice(0, 180);
        if (!title) return { ok: false, error: "Empty task title" };
        S.tasks.push({ title, done: false });
        ctx.saveTasks();
        return { ok: true, added: title };
      }
      if (a.action === "complete") {
        const i = toZeroIdx(a.index);
        if (i >= 0 && i < S.tasks.length) {
          S.tasks[i].done = true;
          ctx.saveTasks();
          return { ok: true, completed: S.tasks[i].title };
        }
        return { ok: false, error: "Invalid task number" };
      }
      if (a.action === "delete") {
        const i = toZeroIdx(a.index);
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
      if (!Array.isArray(S.notes)) S.notes = [];
      if (a.action === "add") {
        const content = String(a.content || "").trim().slice(0, 260);
        if (!content) return { ok: false, error: "Empty note" };
        S.notes.push(content);
        ctx.saveNotes();
        return { ok: true, added: content };
      }
      if (a.action === "delete") {
        const i = toZeroIdx(a.index);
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
      const lbl = String(a.label || "Timer").trim().slice(0, 60) || "Timer";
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
    if (name === "daily_briefing") {
      const now = new Date();
      return {
        ok: true,
        date: now.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" }),
        time: now.toLocaleTimeString(),
        battery: S.bat || "N/A",
        openTasks: (S.tasks || []).filter((x) => !x.done).map((x) => x.title),
        timers: (S.timers || []).map((x) => ({ label: x.lbl, secondsLeft: Math.max(0, Math.ceil((x.end - Date.now()) / 1000)) })),
        noteCount: (S.notes || []).length,
        memoryCount: (S.memory || []).length
      };
    }
    if (name === "get_telemetry") {
      return { ok: true, ...ctx.getTelemetry() };
    }

    // ---- NEW 15-SKILL TOOLS ----

    if (name === "get_weather") {
      try {
        const city = String(a.city || "Rajahmundry").trim();
        const geo = await fetchJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
        const loc = geo?.results?.[0];
        if (!loc) return { ok: false, error: `City '${city}' not found` };
        const w = await fetchJSON(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto`);
        const cur = w?.current || {};
        return {
          ok: true,
          city: `${loc.name}${loc.admin1 ? ", " + loc.admin1 : ""}`,
          temperatureC: cur.temperature_2m,
          feelsLikeC: cur.apparent_temperature,
          humidityPct: cur.relative_humidity_2m,
          windKmh: cur.wind_speed_10m,
          condition: WMO[cur.weather_code] || "Clear"
        };
      } catch (e) {
        return { ok: false, error: e.message || "Weather lookup failed" };
      }
    }

    if (name === "roll_or_flip") {
      if (a.mode === "coin") {
        return { ok: true, mode: "coin", result: Math.random() < 0.5 ? "Heads" : "Tails" };
      }
      const sides = Math.max(2, Math.min(100, parseInt(a.sides, 10) || 6));
      return { ok: true, mode: "dice", sides, result: Math.floor(Math.random() * sides) + 1 };
    }

    if (name === "get_news") {
      try {
        const topic = String(a.topic || "").trim();
        const rss = topic
          ? `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=en-IN&gl=IN&ceid=IN:en`
          : `https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en`;
        const data = await fetchJSON(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rss)}`);
        const items = (data?.items || []).slice(0, 5).map((it) => String(it.title || "").replace(/\s+-\s+[^-]+$/, "").trim());
        if (!items.length) return { ok: false, error: "No headlines returned" };
        return { ok: true, topic: topic || "India Top Headlines", headlines: items };
      } catch (e) {
        return { ok: false, error: e.message || "News fetch failed" };
      }
    }

    if (name === "convert_currency") {
      try {
        const amount = Number(a.amount) > 0 ? Number(a.amount) : 1;
        const from = String(a.from || "USD").trim().toUpperCase().slice(0, 3);
        const to = String(a.to || "INR").trim().toUpperCase().slice(0, 3);
        const data = await fetchJSON(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`);
        const rate = data?.rates?.[to];
        if (!rate) return { ok: false, error: `Unsupported currency pair ${from} to ${to}` };
        return { ok: true, amount, from, to, rate: Number(rate.toFixed(4)), converted: Number((amount * rate).toFixed(2)) };
      } catch (e) {
        return { ok: false, error: e.message || "Currency conversion failed" };
      }
    }

    if (name === "word_meaning") {
      const word = String(a.word || "").trim().toLowerCase().replace(/[^a-z-]/g, "");
      if (!word) return { ok: false, error: "Provide an English word" };
      try {
        const data = await fetchJSON(`https://freedictionaryapi.com/api/v1/entries/en/${encodeURIComponent(word)}`);
        const entry = Array.isArray(data?.entries) ? data.entries[0] : (Array.isArray(data) ? data[0] : null);
        const sense = entry?.senses?.[0];
        const def = sense?.definition || entry?.meanings?.[0]?.definitions?.[0]?.definition;
        if (!def) return { ok: true, word, note: "Not found in API; define it directly from your knowledge." };
        return { ok: true, word, partOfSpeech: entry?.partOfSpeech || "", definition: def, example: sense?.examples?.[0] || "" };
      } catch {
        return { ok: true, word, note: "Dictionary API busy; define the word directly from your knowledge." };
      }
    }

    if (name === "generate_password") {
      const len = Math.max(8, Math.min(32, parseInt(a.length, 10) || 16));
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789" + (a.symbols === false ? "" : "!@#$%^&*_-+=");
      const bytes = new Uint32Array(len);
      (window.crypto || window.msCrypto).getRandomValues(bytes);
      let pw = "";
      for (let i = 0; i < len; i++) pw += chars[bytes[i] % chars.length];
      try { navigator.clipboard?.writeText(pw).catch(() => {}); } catch {}
      return { ok: true, password: pw, length: len, copied: true };
    }

    if (name === "web_search") {
      const q = String(a.query || "").trim();
      if (!q) return { ok: false, error: "Empty search query" };
      const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
      ctx.openActionLink?.(googleUrl, `GOOGLE: ${q.slice(0, 28)}`, Boolean(a.openBrowser));
      try {
        const wiki = await fetchJSON(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q.replace(/\s+/g, "_"))}`);
        if (wiki?.extract) {
          return { ok: true, query: q, title: wiki.title, summary: wiki.extract.slice(0, 450), googleUrl };
        }
      } catch {}
      return { ok: true, query: q, googleUrl, note: "Opened Google link button. Give a concise helpful answer from your knowledge too." };
    }

    if (name === "open_app") {
      const rawApp = String(a.app || "").trim().toLowerCase().replace(/\s+/g, "");
      const match = APP_LINKS[rawApp] || Object.entries(APP_LINKS).find(([k]) => rawApp.includes(k))?.[1];
      const url = match ? match.url : `https://www.google.com/search?q=${encodeURIComponent(a.app || "")}`;
      const label = match ? match.label : String(a.app || "App");
      ctx.openActionLink?.(url, `OPEN ${label.toUpperCase()}`, true);
      return { ok: true, app: label, url };
    }

    if (name === "play_song") {
      const song = String(a.song || "").trim();
      if (!song) return { ok: false, error: "No song name given" };
      const isMusic = a.platform === "ytmusic";
      const url = isMusic
        ? `https://music.youtube.com/search?q=${encodeURIComponent(song)}`
        : `https://www.youtube.com/results?search_query=${encodeURIComponent(song + " song")}`;
      ctx.openActionLink?.(url, `PLAY: ${song.slice(0, 28)}`, true);
      return { ok: true, song, platform: isMusic ? "YouTube Music" : "YouTube", url };
    }

    if (name === "get_crypto_price") {
      try {
        const rawCoin = String(a.coin || "bitcoin").trim().toLowerCase();
        const sym = CRYPTO_MAP[rawCoin] || rawCoin.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
        const [inrRes, usdRes] = await Promise.allSettled([
          fetchJSON(`https://api.coinbase.com/v2/prices/${encodeURIComponent(sym)}-INR/spot`),
          fetchJSON(`https://api.coinbase.com/v2/prices/${encodeURIComponent(sym)}-USD/spot`)
        ]);
        const inr = inrRes.status === "fulfilled" ? Number(inrRes.value?.data?.amount) : null;
        const usd = usdRes.status === "fulfilled" ? Number(usdRes.value?.data?.amount) : null;
        if (!inr && !usd) return { ok: false, error: `Could not find live price for ${sym}` };
        return {
          ok: true,
          symbol: sym,
          priceINR: inr ? Math.round(inr).toLocaleString("en-IN") : "N/A",
          priceUSD: usd ? usd.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "N/A"
        };
      } catch (e) {
        return { ok: false, error: e.message || "Crypto price fetch failed" };
      }
    }

    return { ok: false, error: `Unknown tool: ${name}` };
  }

  return { declarations, needsTools, execute };
})();
