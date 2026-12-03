// Sound, synthesised live with WebAudio — no audio files, nothing to load.
// A sawtooth engine whose pitch follows speed, filtered noise for a skid,
// and short blips for the countdown, laps and the finish. Everything is
// guarded, so a browser without audio just plays silent.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      ctx = new AudioContext();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      engineOsc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      const length = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      skidSource = ctx.createBufferSource();
      skidSource.buffer = buffer;
      skidSource.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1400;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(band);
      band.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSource.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function blip(freq, seconds, gainValue, when = 0) {
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      const t = ctx.currentTime + when;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(gainValue, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + seconds + 0.05);
    } catch {
      // A blip is garnish; never let it break the game.
    }
  }

  return {
    /** Call from a user gesture; also resumes a suspended context. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    /** Per-frame: engine pitch from speed, skid noise while sliding. */
    update(speedRatio, drifting, racing) {
      if (!started || muted || !ctx) return;
      try {
        const t = ctx.currentTime;
        const target = racing ? 0.045 + speedRatio * 0.05 : 0;
        engineGain.gain.setTargetAtTime(target, t, 0.08);
        const freq = 55 + speedRatio * 240;
        engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
        engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, t, 0.05);
        skidGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, t, 0.05);
      } catch {
        // Audio stays best-effort.
      }
    },
    count() {
      if (ensure()) blip(660, 0.12, 0.18);
    },
    go() {
      if (ensure()) blip(990, 0.3, 0.22);
    },
    lap() {
      if (ensure()) {
        blip(880, 0.12, 0.18);
        blip(1174, 0.2, 0.18, 0.1);
      }
    },
    finish() {
      if (ensure()) {
        [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.25, 0.2, i * 0.13));
      }
    },
    toggleMute() {
      muted = !muted;
      if (ctx && engineGain) engineGain.gain.value = 0;
      if (ctx && skidGain) skidGain.gain.value = 0;
      return muted;
    },
  };
}
