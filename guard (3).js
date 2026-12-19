// ---- V.E.N.N.E.L.A Voice/Clap Guard (Fixed) ----
(function () {
  const KEY = "VENNELA_VOICEPRINT_V1";
  let ctx = null, stream = null, analyser = null, timeData = null, freqData = null;
  let running = false;
  let onDoubleClap = null;
  let enrolledPrint = null;

  let recentFrames = [];
  const FRAME_WINDOW_MS = 4500;

  function loadPrint() {
    try { const raw = localStorage.getItem(KEY); enrolledPrint = raw ? JSON.parse(raw) : null; } catch { enrolledPrint = null; }
    return enrolledPrint;
  }
  function savePrint(p) { enrolledPrint = p; try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} }
  function clearPrint() { enrolledPrint = null; try { localStorage.removeItem(KEY); } catch {} }
  function hasPrint() { return !!(enrolledPrint || loadPrint()); }

  async function ensureStream() {
    if (stream && stream.active) {
      if (ctx && ctx.state === "suspended") await ctx.resume().catch(() => {});
      return stream;
    }
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    const src = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    src.connect(analyser);
    timeData = new Float32Array(analyser.fftSize);
    freqData = new Uint8Array(analyser.frequencyBinCount);
    return stream;
  }

  function releaseStream() {
    if (running) return;
    try { stream?.getTracks().forEach((t) => t.stop()); } catch {}
    stream = null;
    try { ctx?.close(); } catch {}
    ctx = null;
    analyser = null;
  }

  function rms(buf) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length);
  }

  function estimatePitch(buf, sampleRate) {
    const SIZE = buf.length;
    let bestOffset = -1, bestCorr = 0;
    const minOff = Math.floor(sampleRate / 400);
    const maxOff = Math.floor(sampleRate / 70);
    for (let offset = minOff; offset <= maxOff; offset++) {
      let corr = 0;
      for (let i = 0; i < SIZE - offset; i++) corr += buf[i] * buf[i + offset];
      if (corr > bestCorr) { bestCorr = corr; bestOffset = offset; }
    }
    if (bestOffset <= 0) return 0;
    return sampleRate / bestOffset;
  }

  function spectralShape(freq) {
    const buckets = 8;
    const per = Math.floor(freq.length / buckets);
    const shape = [];
    for (let b = 0; b < buckets; b++) {
      let sum = 0;
      for (let i = b * per; i < (b + 1) * per; i++) sum += freq[i];
      shape.push(sum / per / 255);
    }
    return shape;
  }

  function cosineSim(a, b) {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    if (!na || !nb) return 0;
    return dot / (Math.sqrt(na) * Math.sqrt(nb));
  }

  function captureFingerprint(seconds) {
    return new Promise(async (resolve, reject) => {
      try {
        await ensureStream();
        const pitches = [];
        const shapes = [];
        const start = performance.now();
        function tick() {
          analyser.getFloatTimeDomainData(timeData);
          analyser.getByteFrequencyData(freqData);
          const level = rms(timeData);
          if (level > 0.02) {
            const p = estimatePitch(timeData, ctx.sampleRate);
            if (p > 60 && p < 500) pitches.push(p);
            shapes.push(spectralShape(freqData));
          }
          if (performance.now() - start < seconds * 1000) requestAnimationFrame(tick);
          else finish();
        }
        function finish() {
          releaseStream();
          if (pitches.length < 3) return reject(new Error("Too quiet — speak closer to the mic and try again."));
          const avgPitch = pitches.reduce((a, b) => a + b, 0) / pitches.length;
          const avgShape = shapes[0].map((_, i) => shapes.reduce((s, sh) => s + sh[i], 0) / shapes.length);
          resolve({ pitch: avgPitch, shape: avgShape, v: 1 });
        }
        tick();
      } catch (e) {
        releaseStream();
        reject(e);
      }
    });
  }

  async function enroll(seconds = 4) {
    const print = await captureFingerprint(seconds);
    savePrint(print);
    return print;
  }

  function matchesEnrolledVoice() {
    if (!hasPrint()) return true;
    if (!analyser) return true;
    const now = performance.now();
    recentFrames = recentFrames.filter((f) => now - f.t <= FRAME_WINDOW_MS);
    if (recentFrames.length < 2) return true;

    const print = enrolledPrint;
    const validPitches = recentFrames.map((f) => f.pitch).filter((p) => p > 60 && p < 500);
    const avgShape = recentFrames[0].shape.map((_, i) =>
      recentFrames.reduce((s, f) => s + f.shape[i], 0) / recentFrames.length
    );

    let score = 0, n = 0;
    if (validPitches.length) {
      const avgPitch = validPitches.reduce((a, b) => a + b, 0) / validPitches.length;
      score += 1 - Math.min(1, Math.abs(avgPitch - print.pitch) / print.pitch);
      n++;
    }
    score += cosineSim(avgShape, print.shape);
    n++;
    const final = n ? score / n : 0;
    recentFrames = [];
    return final > 0.55;
  }

  function startClapListener(callback) {
    onDoubleClap = callback;
    if (running) return;
    running = true;
    recentFrames = [];
    ensureStream().then(() => {
      let lastClap = 0;
      let lastSample = 0;
      function tick() {
        if (!running || !analyser) return;
        analyser.getFloatTimeDomainData(timeData);
        const level = rms(timeData);
        const now = performance.now();

        if (hasPrint() && level > 0.02 && now - lastSample > 100) {
          lastSample = now;
          analyser.getByteFrequencyData(freqData);
          recentFrames.push({
            t: now,
            pitch: estimatePitch(timeData, ctx.sampleRate),
            shape: spectralShape(freqData)
          });
          if (recentFrames.length > 45) recentFrames.shift();
        }

        if (level > 0.25) {
          if (now - lastClap > 120 && now - lastClap < 550) {
            lastClap = 0;
            onDoubleClap && onDoubleClap();
          } else if (now - lastClap > 550 || lastClap === 0) {
            lastClap = now;
          }
        }
        requestAnimationFrame(tick);
      }
      tick();
    }).catch(() => { running = false; });
  }

  function stopClapListener() {
    running = false;
    onDoubleClap = null;
    recentFrames = [];
    releaseStream();
  }

  window.VENNELA = window.VENNELA || {};
  window.VENNELA.Guard = {
    enroll, hasPrint, clearPrint, matchesEnrolledVoice,
    startClapListener, stopClapListener, ensureStream
  };
})();

