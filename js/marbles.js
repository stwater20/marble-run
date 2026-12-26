// A separate keepsake box. Switching places or receiving a marble never touches a track draft.
(() => {
  "use strict";
  const key = "marble-run-keepsakes-v1";
  const places = [
    { id: "night", name: "雪夜山屋", layout: 1 },
    { id: "grove", name: "晨光森林", layout: 2 },
    { id: "sea", name: "日落海岸", layout: 3 },
  ];
  // Each row belongs to a place. The same colours drive the picker and the 3D glass.
  const marbles = [
    ["冰河藍", "#1061c8", "#74f4ff", "#e8fcff"],
    ["月光石", "#7150d6", "#d5afff", "#fff6c1"],
    ["極光雪", "#172169", "#1cedd6", "#f59aff"],
    ["青苔綠", "#076f58", "#77f6a4", "#e5ffc1"],
    ["蜂蜜糖", "#c35b09", "#ffc72f", "#fff4b7"],
    ["螢火森", "#114352", "#9ee536", "#ffff97"],
    ["珊瑚橙", "#d43934", "#ff9760", "#ffeb99"],
    ["水蜜桃", "#ba246c", "#ff8ec2", "#ffeaca"],
    ["暮光海", "#451696", "#ff615b", "#ffda61"],
  ].map(([name, base, light, vein], id) => ({
    id, name, base, light, vein, place: Math.floor(id / 3), goal: [0, 1, 5][id % 3],
  }));
  const hasIndex = (list, n) => Number.isInteger(n) && n >= 0 && n < list.length;
  const laps = places.map(() => 0);
  const gifts = new Set();
  // A saved page can resume after a gift was opened in another tab.
  function mergeProgress() {
    let data;
    try { data = JSON.parse(localStorage.getItem(key)); } catch { return; }
    for (let i = 0; i < laps.length; i++) {
      const n = data?.laps?.[i];
      if (Number.isSafeInteger(n) && n > laps[i]) laps[i] = n;
    }
    if (Array.isArray(data?.gifts)) {
      for (const id of data.gifts) if (hasIndex(marbles, id)) gifts.add(id);
    }
    return data;
  }
  const saved = mergeProgress();
  let place = hasIndex(places, saved?.place) ? saved.place : 0;
  function earned(id) {
    return hasIndex(marbles, id) && (gifts.has(id) || laps[marbles[id].place] >= marbles[id].goal);
  }
  let selected = earned(saved?.selected) ? saved.selected : place * 3;
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ place, selected, laps, gifts: [...gifts] }));
    } catch { /* Storage is optional */ }
  }
  function visit(next) {
    if (!hasIndex(places, next) || place === next) return;
    mergeProgress();
    place = next;
    selected = place * 3;
    save();
  }
  function collect(id) {
    if (!hasIndex(marbles, id)) return;
    gifts.add(id);
    choose(id);
  }
  function choose(id) {
    mergeProgress();
    if (!earned(id)) return;
    selected = id;
    save();
  }
  function lap() {
    mergeProgress();
    laps[place]++;
    save();
    return marbles.find(m => m.place === place && laps[place] === m.goal && !gifts.has(m.id));
  }
  function paint(node, id) {
    const m = marbles[id];
    node.style.setProperty("--base", m.base);
    node.style.setProperty("--light", m.light);
    node.style.setProperty("--vein", m.vein);
  }
  globalThis.MarbleBox = {
    places, marbles, earned, choose, collect, visit, lap, paint, mergeProgress,
    get place() { return places[place]; },
    get selected() { return marbles[selected]; },
    get laps() { return laps[place]; },
  };
})();
