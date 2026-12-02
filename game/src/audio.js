// Procedural WebAudio: engine pitch follows speed, tyres hiss while drifting,
// and short synth blips mark checkpoints, laps, boost pads and the finish.
// Nothing plays until the first user gesture creates the context.

export function createAudio() {
  let ctx = null, engineOsc = null, engineGain = null, skidGain = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(filter); filter.connect(engineGain); engineGain.connect(ctx.destination);
    engineOsc.start();
    // Skid: filtered noise loop.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.8;
    skidGain = ctx.createGain(); skidGain.gain.value = 0;
    noise.connect(bp); bp.connect(skidGain); skidGain.connect(ctx.destination);
    noise.start();
    return true;
  }

  function blip(freq, dur, type = 'sine', vol = 0.16, delay = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    setMuted(m) { muted = m; if (engineGain) engineGain.gain.value = 0; if (skidGain) skidGain.gain.value = 0; },
    get muted() { return muted; },
    update(speedKmh, drifting, boosting, racing) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const rpm = Math.min(1, speedKmh / 230);
      engineOsc.frequency.setTargetAtTime(55 + rpm * 165 + (boosting ? 30 : 0), t, 0.05);
      engineGain.gain.setTargetAtTime(racing ? 0.05 + rpm * 0.05 : 0, t, 0.08);
      skidGain.gain.setTargetAtTime(drifting ? 0.11 : 0, t, 0.05);
    },
    checkpoint() { blip(880, 0.12, 'sine', 0.14); blip(1320, 0.16, 'sine', 0.12, 0.07); },
    lap() { blip(660, 0.12, 'triangle', 0.16); blip(990, 0.2, 'triangle', 0.16, 0.1); },
    pad() { blip(520, 0.1, 'square', 0.08); blip(1040, 0.14, 'square', 0.08, 0.06); },
    wall() { blip(120, 0.12, 'sawtooth', 0.12); },
    count(final) { blip(final ? 1046 : 523, final ? 0.35 : 0.14, 'triangle', 0.18); },
    finish() { [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.22, 'triangle', 0.16, i * 0.13)); },
  };
}
