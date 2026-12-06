// Optionaler, sehr leiser Ton zur Eröffnungsanimation (WebAudio, keine Datei).
// Standardmäßig aus; schlägt still fehl, wenn der Browser Audio blockiert.

export function playIntroSound(chimeAt: number): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    if (ac.state === 'suspended') void ac.resume().catch(() => undefined);
    const now = ac.currentTime;
    const master = ac.createGain();
    master.gain.value = 0.12;
    master.connect(ac.destination);

    // leises Federkratzen: gefiltertes Rauschen
    const len = Math.round(ac.sampleRate * 0.6);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 900));
    const noise = ac.createBufferSource();
    noise.buffer = buf;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3200;
    bp.Q.value = 0.9;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0, now);
    ng.gain.linearRampToValueAtTime(0.35, now + 0.08);
    ng.gain.linearRampToValueAtTime(0, now + 0.6);
    noise.connect(bp).connect(ng).connect(master);
    noise.start(now);

    // weicher Zweiklang beim Produktlogo
    [523.25, 783.99].forEach((f, i) => {
      const o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ac.createGain();
      const t = now + chimeAt + i * 0.09;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.5, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 1.3);
    });
    window.setTimeout(() => void ac.close().catch(() => undefined), (chimeAt + 2) * 1000);
  } catch {
    /* Ton ist optional */
  }
}
