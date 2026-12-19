// ---- V.E.N.N.E.L.A Voice/Clap Guard ----
// Adds: (1) double-clap wake gesture, (2) rough "is this roughly my voice" filter.
// HONEST LIMITS (read before relying on this):
//  - A clap carries no identity. The clap detector only recognizes the RHYTHM
//    (two sharp sounds ~150-500ms apart), not who made it. Anyone clapping the
//    same pattern near the phone will trigger it.
//  - The voice check is a rough similarity filter (pitch + rough tone shape),
//    not real speaker-verification security. It cuts out most other voices and
//    background noise, but a similar-sounding voice could still pass sometimes.
//    Do not rely on this for privacy, safety, or anything sensitive.
(function () {
  const KEY = "VENNELA_VOICEPRINT_V1";
  let ctx = null, stream = null, analyser = null, timeData = null, freqData = null;
  let running = false;
  let clapTimes = [];
  let onDoubleClap = null;
  let onVoiceFrame = null; // called continuously with {matches, score} while enrolled+listening
  let enrolledPrint = null;

  function loadPrint() {
    try { const raw = localStorage.getItem(KEY); enrolledPrint = raw ? JSON.parse(raw) : null; } catch { enrolledPrint = null; }
    return enrolledPrint;
  }
  function savePrint(p) { enrolledPrint = p; try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} }
  function clearPrint() { enrolledPrint = null; try { localStorage.removeItem(KEY); } catch {} }
  function hasPrint() { return !!(enrolledPrint || loadPrint()); }

  async function ensureStream() {
    if (stream) return stream;
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    const src = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    src.connect(analyser);
    timeData = new Float32Array(analyser.fftSize);
    freqData = new Uint8Array(analyser.frequencyBinCount);
    return stream;
  }

  function rms(buf) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length);
  }

  // Rough autocorrelation pitch estimate (good enough to compare two voices, not lab-grade).
  function estimatePitch(buf, sampleRate) {
    const SIZE = buf.length;
    let bestOffset = -1, bestCorr = 0;
    const minOff = Math.floor(sampleRate / 400); // ~400Hz
    const maxOff = Math.floor(sampleRate / 70);  // ~70Hz
    for (let offset = minOff; offset <= maxOff; offset++) {
      let corr = 0;
      for (let i = 0; i < SIZE - offset; i++) corr += buf[i] * buf[i + offset];
      if (corr > bestCorr) { bestCorr = corr; bestOffset = offset; }
    }
    if (bestOffset <= 0) return 0;
    return sampleRate / bestOffset;
  }

  // Rough spectral shape: coarse energy histogram across frequency bins (stand-in for timbre).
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

  // Record ~N seconds of voiced audio and build a fingerprint: avg pitch + avg spectral shape.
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
          if (level > 0.02) { // only use voiced frames, skip silence
            const p = estimatePitch(timeData, ctx.sampleRate);
            if (p > 60 && p < 500) pitches.push(p);
            shapes.push(spectralShape(freqData));
          }
          if (performance.now() - start < seconds * 1000) requestAnimationFrame(tick);
          else finish();
        }
        function finish() {
          if (pitches.length < 3) return reject(new Error("Too quiet — speak closer to the mic and try again."));
          const avgPitch = pitches.reduce((a, b) => a + b, 0) / pitches.length;
          const avgShape = shapes[0].map((_, i) => shapes.reduce((s, sh) => s + sh[i], 0) / shapes.length);
          resolve({ pitch: avgPitch, shape: avgShape, v: 1 });
        }
        tick();
      } catch (e) { reject(e); }
    });
  }

  async function enroll(seconds = 4) {
    const print = await captureFingerprint(seconds);
    savePrint(print);
    return print;
  }

  // Compare the last ~0.6s of live audio against the enrolled print.
  function matchesEnrolledVoice() {
    if (!analyser) return true; // guard not active yet — don't block
    if (!hasPrint()) return true; // nothing enrolled — don't block, just unguarded
    analyser.getFloatTimeDomainData(timeData);
    analyser.getByteFrequencyData(freqData);
    const level = rms(timeData);
    if (level < 0.015) return false; // too quiet to judge, treat as no-match for safety
    const p = estimatePitch(timeData, ctx.sampleRate);
    const shape = spectralShape(freqData);
    const print = enrolledPrint;
    let score = 0, n = 0;
    if (p > 60 && p < 500) { score += 1 - Math.min(1, Math.abs(p - print.pitch) / print.pitch); n++; }
    score += cosineSim(shape, print.shape); n++;
    const final = n ? score / n : 0;
    return final > 0.55; // lenient threshold — this is a soft filter, not a lock
  }

  // Listen continuously for a double-clap: two sharp level spikes 150-500ms apart.
  function startClapListener(callback) {
    onDoubleClap = callback;
    if (running) return;
    running = true;
    ensureStream().then(() => {
      let lastClap = 0;
      function tick() {
        if (!running) return;
        analyser.getFloatTimeDomainData(timeData);
        const level = rms(timeData);
        if (level > 0.25) { // sharp transient
          const now = performance.now();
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
    }).catch(() => {});
  }

  function stopClapListener() { running = false; onDoubleClap = null; }

  window.VENNELA = window.VENNELA || {};
  window.VENNELA.Guard = {
    enroll, hasPrint, clearPrint, matchesEnrolledVoice,
    startClapListener, stopClapListener, ensureStream
  };
})();
