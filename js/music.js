(() => {
  "use strict";

  // A small, original music-box loop synthesised with Web Audio.
  const BPM = 76;
  const STEP = 60 / BPM / 2;
  const ARPS = [
    [62, 69, 74, 78, 74, 69, 66, 69],
    [59, 66, 71, 74, 71, 66, 62, 66],
    [55, 62, 67, 71, 67, 62, 59, 62],
    [57, 64, 69, 73, 69, 64, 61, 64],
  ];
  const BASS = [50, 47, 43, 45];
  const MELODY = [
    { 0: 78, 3: 81, 6: 78 },
    { 0: 78, 2: 76, 4: 74, 6: 76 },
    { 0: 74, 3: 79, 6: 78 },
    { 0: 76, 4: 73, 6: 76 },
    { 0: 81, 2: 78, 4: 74, 6: 78 },
    { 0: 83, 3: 81, 6: 78 },
    { 0: 79, 2: 78, 4: 76, 6: 74 },
    { 0: 76, 4: 73, 6: 69 },
  ];
  const LOOP = MELODY.length * 8;
  const frequency = (note) => 440 * 2 ** ((note - 69) / 12);

  let context = null;
  let master = null;
  let bus = null;
  let timer = null;
  let step = 0;
  let nextTime = 0;
  let playing = false;

  function graph() {
    const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    context = new AudioContext({ latencyHint: "playback" });
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    const tone = context.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 5200;
    tone.connect(master);
    bus = context.createGain();
    bus.connect(tone);
    const delay = context.createDelay(1);
    delay.delayTime.value = STEP * 1.5;
    const feedback = context.createGain();
    feedback.gain.value = 0.32;
    const wet = context.createGain();
    wet.gain.value = 0.28;
    const damp = context.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.value = 2400;
    bus.connect(delay);
    delay.connect(damp).connect(feedback).connect(delay);
    damp.connect(wet).connect(tone);
  }

  function tine(note, time, level, decay = 1.9) {
    const out = context.createGain();
    out.gain.setValueAtTime(0.0001, time);
    out.gain.exponentialRampToValueAtTime(level, time + 0.004);
    out.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    out.connect(bus);
    const partials = [[1, 1, "sine"], [3.98, 0.16, "sine"], [2, 0.12, "triangle"]];
    for (const [ratio, gain, type] of partials) {
      const oscillator = context.createOscillator();
      const amount = context.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency(note) * ratio;
      amount.gain.value = gain;
      oscillator.connect(amount).connect(out);
      oscillator.start(time);
      oscillator.stop(time + decay + 0.05);
      oscillator.onended = () => { oscillator.disconnect(); amount.disconnect(); };
    }
    setTimeout(() => out.disconnect(), (time - context.currentTime + decay + 0.2) * 1000);
  }

  function schedule() {
    while (nextTime < context.currentTime + 0.35) {
      const bar = Math.floor(step / 8) % MELODY.length;
      const beat = step % 8;
      const chord = bar % 4;
      tine(ARPS[chord][beat], nextTime, beat === 0 ? 0.07 : 0.045, 1.4);
      const lead = MELODY[bar][beat];
      if (lead) tine(lead, nextTime + 0.006, 0.1, 2.2);
      if (beat === 0) tine(BASS[chord], nextTime, 0.09, 3.2);
      nextTime += STEP;
      step = (step + 1) % LOOP;
    }
  }

  function start() {
    if (!context) graph();
    context.resume();
    nextTime = context.currentTime + 0.08;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setTargetAtTime(0.5, context.currentTime, 0.6);
    clearInterval(timer);
    timer = setInterval(schedule, 90);
    schedule();
    playing = true;
  }

  function stop() {
    if (!context) return;
    master.gain.setTargetAtTime(0, context.currentTime, 0.25);
    clearInterval(timer);
    timer = null;
    playing = false;
    setTimeout(() => { if (!playing) context.suspend(); }, 1200);
  }

  document.addEventListener("visibilitychange", () => {
    if (!context || !playing) return;
    if (document.hidden) context.suspend();
    else context.resume();
  });

  globalThis.MarbleMusic = Object.freeze({
    toggle() { if (playing) stop(); else start(); return playing; },
    get playing() { return playing; },
  });
})();
