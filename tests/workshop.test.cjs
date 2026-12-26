// Run with node --test tests/workshop.test.cjs (no build or dependencies needed).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const scripts = ["marbles", "circuit", "assembly"].map(name =>
  readFileSync(join(__dirname, "../js", name + ".js"), "utf8"));

function workshop(store = new Map()) {
  const context = {
    localStorage: {
      getItem: key => store.get(key),
      setItem: (key, value) => store.set(key, value),
    },
  };
  for (const source of scripts) runInNewContext(source, context);
  return context;
}

test("Laps unlock two marbles per scene and the selection survives reload", () => {
  const storage = new Map();
  const box = workshop(storage).MarbleBox;
  for (const [place] of box.places.entries()) {
    box.visit(place);
    assert.equal(box.laps, 0);
    assert.equal(box.lap().id, place * 3 + 1);
    for (let i = 0; i < 3; i++) assert.equal(box.lap(), undefined);
    assert.equal(box.lap().id, place * 3 + 2);
  }
  box.choose(8);
  const loaded = workshop(storage).MarbleBox;
  assert.equal(loaded.marbles.filter(m => loaded.earned(m.id)).length, 9);
  assert.equal(loaded.selected.id, 8);
  assert.equal(loaded.place.id, "sea");
});

test("A gift unlocks its own marble, survives other tabs and leaves the draft alone", () => {
  const storage = new Map([["marble-run-workshop-v1", "draft"]]);
  const box = workshop(storage).MarbleBox;
  box.choose(8);
  assert.equal(box.selected.id, 0);
  workshop(storage).MarbleBox.collect(8);
  box.lap();
  const loaded = workshop(storage).MarbleBox;
  assert.equal(loaded.earned(8), true);
  assert.equal(loaded.earned(7), false);
  assert.equal(storage.get("marble-run-workshop-v1"), "draft");
});

test("Both kinds of links retain a closed eight-piece custom circuit and a stock circuit", () => {
  const { MarbleAssembly: a, MarbleCircuit: c } = workshop();
  const layout = [];
  for (let i = 0; i < 8; i++) layout.push(a.suggestPiece(layout, i % 2 ? "left" : "rail", "part-" + i));
  for (const pieces of [layout, a.defaultPieces()]) {
    for (const preview of [false, true]) {
      const hash = (preview ? "#run=" : "#b=") + a.encodeShare(pieces, preview);
      assert.equal(a.decodeShare(hash, !preview), null);
      const model = a.analyze(a.decodeShare(hash, preview));
      assert.ok(model.closed);
      assert.equal(model.connectedCount, pieces.length);
      let laps = 0;
      const sim = new c.Simulation(model.route, { onLap: () => laps++ });
      sim.spawn(8);
      for (let i = 0; i < 1800; i++) sim.step(1 / 60);
      assert.ok(laps >= 3);
      assert.equal(sim.balls[0].palette, 8);
    }
  }
  const broken = a.encodeShare(layout.slice(1), true);
  assert.equal(a.analyze(a.decodeShare("#run=" + broken, true)).closed, false);
});
