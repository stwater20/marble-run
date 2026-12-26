(() => {
  "use strict";

  const CUES = {
    click: {
      cooldown: 0.075,
      tones: [{ frequency: 436, end: 242, duration: 0.035, level: 0.12, type: "triangle" }],
    },
    release: {
      cooldown: 0.15,
      tones: [
        { frequency: 312, end: 158, duration: 0.085, level: 0.20, type: "triangle" },
        { frequency: 542, end: 401, duration: 0.035, level: 0.08 },
      ],
      noise: { frequency: 720, duration: 0.042, level: 0.14 },
    },
    joint: {
      cooldown: 0.095,
      tones: [{ frequency: 670, end: 260, duration: 0.036, level: 0.065, type: "triangle" }],
      noise: { frequency: 1150, duration: 0.035, level: 0.08 },
    },
    lap: {
      cooldown: 0.45,
      tones: [
        { frequency: 392, end: 378, duration: 0.12, level: 0.15, type: "triangle" },
        { frequency: 523, end: 501, delay: 0.06, duration: 0.15, level: 0.12 },
      ],
    },
    drop: {
      cooldown: 0.25,
      tones: [{ frequency: 183, end: 105, duration: 0.094, level: 0.14, type: "triangle" }],
      noise: { frequency: 490, duration: 0.055, level: 0.17 },
    },
  };

  function makeNoise(context) {
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.06), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
    return buffer;
  }

  function makeGraph(AudioContext) {
    const context = new AudioContext({ latencyHint: "interactive" });
    try {
      const master = context.createGain();
      const motor = context.createGain();
      master.gain.value = 0;
      motor.gain.value = 0;
      master.connect(context.destination);
      motor.connect(master);

      const body = context.createOscillator();
      body.type = "triangle";
      body.frequency.value = 68;
      body.connect(motor);
      body.start();

      const overtone = context.createOscillator();
      const level = context.createGain();
      overtone.frequency.value = 104;
      level.gain.value = 0.24;
      overtone.connect(level).connect(motor);
      overtone.start();
      const noise = makeNoise(context);
      const wheel = context.createBufferSource();
      wheel.buffer = noise;
      wheel.loop = true;
      const resonance = context.createBiquadFilter();
      resonance.type = "bandpass";
      resonance.Q.value = 1.6;
      const rolling = context.createGain();
      rolling.gain.value = 0;
      wheel.connect(resonance).connect(rolling).connect(master);
      wheel.start();
      return { context, master, motor, noise, rolling, resonance };
    } catch (error) {
      context.close().catch(() => {});
      throw error;
    }
  }

  function voice(graph, source, { start, duration, level }, filter) {
    const envelope = graph.context.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(level, start + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    if (filter) source.connect(filter).connect(envelope);
    else source.connect(envelope);
    envelope.connect(graph.master);
    source.onended = () => {
      source.disconnect();
      filter?.disconnect();
      envelope.disconnect();
    };
    source.start(start);
    source.stop(start + duration + 0.012);
  }

  function playTone(graph, spec) {
    const { context } = graph;
    const start = context.currentTime + (spec.delay ?? 0);
    const source = context.createOscillator();
    source.type = spec.type ?? "sine";
    source.frequency.setValueAtTime(spec.frequency, start);
    source.frequency.exponentialRampToValueAtTime(spec.end, start + spec.duration);
    voice(graph, source, { ...spec, start });
  }

  function playNoise(graph, spec) {
    const { context } = graph;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    source.buffer = graph.noise;
    filter.type = "bandpass";
    filter.frequency.value = spec.frequency;
    filter.Q.value = 0.8;
    voice(graph, source, { ...spec, start: context.currentTime }, filter);
  }

  function create() {
    const doc = globalThis.document;
    let graph;
    let enabled = false;
    let disposed = false;
    let motorOn = false;
    let suspendTimer;
    const lastCue = {};

    function setLevels() {
      if (!graph) return;
      const audible = enabled && !doc?.hidden;
      const time = graph.context.currentTime;
      graph.master.gain.setTargetAtTime(audible ? 0.33 : 0, time, 0.026);
      graph.motor.gain.setTargetAtTime(audible && motorOn ? 0.028 : 0, time, 0.10);
    }

    function setEnabled(next) {
      clearTimeout(suspendTimer);
      if (disposed) return false;
      if (next && !graph) {
        const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!AudioContext) return false;
        try {
          graph = makeGraph(AudioContext);
        } catch {
          return false;
        }
      }
      enabled = Boolean(next);
      if (!graph) return enabled;
      setLevels();
      if (enabled) {
        graph.context.resume().catch(() => {});
      } else {
        suspendTimer = setTimeout(() => {
          if (!enabled && graph) graph.context.suspend().catch(() => {});
        }, 160);
      }
      return enabled;
    }

    function play(name) {
      if (!enabled || !graph || doc?.hidden || graph.context.state !== "running") return;
      const { currentTime } = graph.context;
      const cue = CUES[name];
      if (currentTime - (lastCue[name] ?? -Infinity) < cue.cooldown) return;
      lastCue[name] = currentTime;
      for (const tone of cue.tones) playTone(graph, tone);
      if (cue.noise) playNoise(graph, cue.noise);
    }

    let lastSpeed = 0;
    function update(running, activeCount, speed = 0) {
      const next = Boolean(running) && activeCount > 0;
      const roll = next && enabled ? Math.round(speed * 2) / 2 : 0;
      if (graph && roll !== lastSpeed) {
        const time = graph.context.currentTime;
        graph.resonance.frequency.setTargetAtTime(245 + roll * 49, time, 0.05);
        graph.rolling.gain.setTargetAtTime(roll * 0.012, time, 0.05);
        lastSpeed = roll;
      }
      if (next === motorOn) return;
      motorOn = next;
      setLevels();
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      enabled = false;
      clearTimeout(suspendTimer);
      doc?.removeEventListener("visibilitychange", setLevels);
      graph?.context.close().catch(() => {});
      graph = undefined;
    }

    doc?.addEventListener("visibilitychange", setLevels);
    return {
      setEnabled,
      click: () => play("click"),
      joint: () => play("joint"),
      release: () => play("release"),
      lap: () => play("lap"),
      drop: () => play("drop"),
      update,
      dispose,
    };
  }

  globalThis.MarbleSound = { create };
})();
