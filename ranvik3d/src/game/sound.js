// Procedural WebAudio: footsteps, UI cues and location ambience (no audio files needed).
export class Sound {
  constructor() { this.ctx = null; this.amb = null; this.loc = 'exterior'; }
  start() {
    const init = () => {
      if (this.ctx) return;
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      this.master = this.ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(this.ctx.destination);
      const n = this.ctx.sampleRate * 2, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
      let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.5 + last * 6; }
      this.noise = b;
      this.setAmbience(this.loc);
    };
    addEventListener('pointerdown', init, { once: true }); addEventListener('keydown', init, { once: true });
  }
  src(rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = rate; return s; }
  burst(freq, q, dur, vol, type = 'bandpass', delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, s = this.src(1), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(freq, dur, vol, type = 'sine', delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  step(run, space) {
    const v = run ? 0.32 : 0.22, j = 0.85 + Math.random() * 0.3;
    if (space === 'city') { this.burst(1400 * j, 1.4, 0.07, v); this.burst(380 * j, 2, 0.05, v * 0.6); }
    else if (space === 'tavern') { this.burst(520 * j, 3, 0.09, v * 1.2); this.burst(160, 4, 0.08, v * 0.8, 'bandpass', 0.01); }
    else { this.burst(2600 * j, 0.7, 0.12, v * 0.7, 'highpass'); this.burst(500 * j, 1, 0.06, v * 0.5); }
  }
  chime() { [659, 880, 1319].forEach((f, i) => this.tone(f, 1.4, 0.06, 'sine', i * 0.08)); }
  coin() { this.tone(2400, 0.25, 0.05, 'triangle'); this.tone(3200, 0.2, 0.04, 'triangle', 0.06); }
  door() { this.burst(220, 6, 0.4, 0.3); this.burst(90, 3, 0.3, 0.35, 'lowpass', 0.25); }
  gate() { this.burst(120, 5, 1.1, 0.35); this.burst(60, 2, 0.6, 0.4, 'lowpass', 0.8); }
  locked() { this.burst(900, 8, 0.12, 0.25); this.burst(700, 8, 0.12, 0.2, 'bandpass', 0.14); }
  voice(v = 1) { for (let i = 0; i < 3; i++) this.burst(300 + Math.random() * 500, 6, 0.09, 0.05 * v, 'bandpass', i * 0.11); }
  setAmbience(loc) {
    this.loc = loc; if (!this.ctx) return;
    if (this.amb) { const old = this.amb; old.g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.6); setTimeout(() => old.nodes.forEach((n) => n.stop?.()), 800); }
    const g = this.ctx.createGain(); g.gain.value = 0; g.connect(this.master); const nodes = [];
    const layer = (rate, type, freq, q, vol) => { const s = this.src(rate), f = this.ctx.createBiquadFilter(), lg = this.ctx.createGain(); f.type = type; f.frequency.value = freq; f.Q.value = q; lg.gain.value = vol; s.connect(f).connect(lg).connect(g); s.start(); nodes.push(s); return lg; };
    if (loc === 'exterior') { this.windG = layer(0.5, 'lowpass', 500, 0.5, 0.22); layer(1, 'highpass', 5000, 0.3, 0.02); }
    else if (loc === 'city') { this.windG = layer(0.5, 'lowpass', 350, 0.5, 0.08); this.crowd = layer(1, 'bandpass', 600, 1.5, 0.05); }
    else { layer(1, 'lowpass', 180, 0.7, 0.12); this.crowd = layer(1, 'bandpass', 520, 2, 0.035); this.fire = true; }
    g.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 1.2);
    this.amb = { g, nodes };
  }
  update(dt, player) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.windG) this.windG.gain.setTargetAtTime(this.loc === 'exterior' ? 0.18 + 0.1 * Math.sin(t * 0.3) + 0.06 * Math.sin(t * 1.1) : 0.07, t, 0.5);
    if (this.crowd) this.crowd.gain.setTargetAtTime(0.03 + 0.02 * Math.abs(Math.sin(t * 0.7)), t, 0.3);
    if (this.loc === 'tavern' && Math.random() < dt * 9) this.burst(2500 + Math.random() * 3000, 4, 0.03, 0.04);
  }
}
