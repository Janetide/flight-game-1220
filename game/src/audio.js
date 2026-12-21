// audio.js — procedural sound, no audio files: an engine hum that follows
// the throttle, wind noise, a ring chime and a crash thud, all WebAudio.

export function createAudio() {
  let ctx = null;
  let engineOsc = null, engineGain = null, windGain = null, windSrc = null;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      // Engine: two detuned saws through a lowpass, pitch follows throttle.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 70;
      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 71.5;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 420;
      engineOsc.connect(filt); osc2.connect(filt);
      filt.connect(engineGain); engineGain.connect(ctx.destination);
      engineOsc.start(); osc2.start();
      // Wind: looped noise, louder with speed.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      windSrc = ctx.createBufferSource();
      windSrc.buffer = buf; windSrc.loop = true;
      const windFilt = ctx.createBiquadFilter();
      windFilt.type = 'bandpass'; windFilt.frequency.value = 500;
      windGain = ctx.createGain(); windGain.gain.value = 0.0;
      windSrc.connect(windFilt); windFilt.connect(windGain);
      windGain.connect(ctx.destination);
      windSrc.start();
    } catch {
      ctx = null;
    }
  }

  function setEngine(throttle, speed) {
    if (!ctx || !engineGain) return;
    const t = ctx.currentTime;
    engineGain.gain.setTargetAtTime(0.05 + throttle * 0.06, t, 0.1);
    if (engineOsc) engineOsc.frequency.setTargetAtTime(62 + throttle * 90 + speed * 0.25, t, 0.1);
    if (windGain) windGain.gain.setTargetAtTime(Math.min(0.10, speed * 0.0011), t, 0.15);
  }

  function blip(freq, dur, vol, type = 'sine') {
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur);
  }

  return {
    ensure,
    setEngine,
    ring() { blip(880, 0.18, 0.16); setTimeout(() => blip(1318, 0.28, 0.14), 90); },
    thud() { blip(70, 0.5, 0.3, 'triangle'); blip(45, 0.7, 0.25, 'sine'); },
    land() { blip(523, 0.15, 0.14); setTimeout(() => blip(784, 0.25, 0.14), 110); },
  };
}
