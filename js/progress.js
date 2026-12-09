(() => {
  "use strict";

  // Shared progress store: challenge stars, badges and lifetime stats.
  // Used by the landing page, the workshop and the physics lessons.
  const KEY = "marble-run-progress-v1";
  const SPRITE = new URL("../img/sprite.svg", document.currentScript?.src ?? location.href).href;

  const has = (type) => (c) => c.types.has(type);
  const count = (type) => (c) => c.typeCounts[type] ?? 0;

  const CHALLENGES = Object.freeze([
    {
      id: "c1", numeral: "I", tag: "入門", title: "初次閉環",
      brief: "從升降機出口出發，鋪一條能回到升降機入口的路。升降機高 5.05，所有零件的落差加起來也要剛好 5.05。",
      goals: [
        { text: "接通閉環", test: (c) => c.closed },
        { text: "完成 3 圈循環", test: (c) => c.closed && c.laps >= 3 },
        { text: "只用 8 件零件", test: (c) => c.closed && c.count <= 8 },
      ],
      hints: [
        "4 段下坡（各 1.15）加 4 個彎道（各 0.11），落差合計剛好 5.05。",
        "新零件會自動接在軌道末端。試著讓下坡與右彎交替出現。",
        "解法：下坡 → 右彎 → 下坡 → 右彎 → 下坡 → 右彎 → 下坡 → 右彎。",
      ],
    },
    {
      id: "c2", numeral: "II", tag: "螺旋", title: "螺旋迴廊",
      brief: "螺旋軌繞柱一圈、落差 1.04。把它編進閉環裡。接點容許約 ±0.12 的高度誤差，總落差在 4.93～5.17 之間都接得上。",
      goals: [
        { text: "閉環中包含螺旋軌", test: (c) => c.closed && has("helix")(c) },
        { text: "完成 5 圈循環", test: (c) => c.closed && has("helix")(c) && c.laps >= 5 },
        { text: "9 件以內完成", test: (c) => c.closed && has("helix")(c) && c.count <= 9 },
      ],
      hints: [
        "螺旋軌的出口和入口方向相同，可以把它當成一段比較短的下坡。",
        "這關要用到左彎：路線先往外繞，再用三個右彎折返。直軌能補足長度。",
        "解法：直軌 → 下坡 → 左彎 → 右彎 → 右彎 → 右彎 → 下坡 → 下坡 → 螺旋軌。",
      ],
    },
    {
      id: "c3", numeral: "III", tag: "翻轉", title: "雙重翻轉",
      brief: "垂直翻轉會讓軌道往右側移 0.27。單獨一個很難對齊——那就用兩個，讓偏移互相抵消。",
      goals: [
        { text: "閉環中包含垂直翻轉", test: (c) => c.closed && has("loop")(c) },
        { text: "使用兩個垂直翻轉", test: (c) => c.closed && count("loop")(c) >= 2 },
        { text: "9 件以內完成", test: (c) => c.closed && has("loop")(c) && c.count <= 9 },
      ],
      hints: [
        "兩個翻轉放在方向相反的兩邊，側移就會抵消。",
        "這條路線同時用到翻轉、螺旋和波浪：先左彎、右彎，再接翻轉與螺旋。",
        "解法：左彎 → 右彎 → 垂直翻轉 → 螺旋軌 → 右彎 → 右彎 → 波浪軌 → 垂直翻轉 → 螺旋軌。",
      ],
    },
    {
      id: "c4", numeral: "IV", tag: "節奏", title: "波浪三重奏",
      brief: "波浪軌左右擺盪、落差 0.50。湊出三段波浪，再讓機台穩穩地跑十圈。",
      goals: [
        { text: "閉環中包含 2 段波浪軌", test: (c) => c.closed && count("wave")(c) >= 2 },
        { text: "包含 3 段波浪軌", test: (c) => c.closed && count("wave")(c) >= 3 },
        { text: "連續 10 圈零掉落", test: (c) => c.closed && count("wave")(c) >= 2 && c.laps >= 10 && c.drops === 0 },
      ],
      hints: [
        "三段波浪合計落差 1.50，剩下的 3.55 交給其他零件。",
        "試試四個右彎、一個垂直翻轉和兩個螺旋軌。",
        "解法：右彎 → 垂直翻轉 → 右彎 → 螺旋軌 → 螺旋軌 → 右彎 → 波浪軌 → 右彎 → 波浪軌 → 波浪軌。",
      ],
    },
    {
      id: "c5", numeral: "V", tag: "組合", title: "百變工匠",
      brief: "直軌、下坡、彎道、波浪、翻轉、螺旋——一條軌道能塞進幾種零件？左彎和右彎分開計算。",
      goals: [
        { text: "使用 5 種零件", test: (c) => c.closed && c.types.size >= 5 },
        { text: "使用 6 種零件", test: (c) => c.closed && c.types.size >= 6 },
        { text: "6 種零件且 10 件以內", test: (c) => c.closed && c.types.size >= 6 && c.count <= 10 },
      ],
      hints: [
        "第二關的解法就有 5 種零件，可以從那裡開始改。",
        "連續兩個左彎能讓軌道掉頭；兩個翻轉的側移可以互相抵消。",
        "解法：直軌 → 左彎 → 左彎 → 下坡 → 波浪軌 → 垂直翻轉 → 左彎 → 左彎 → 垂直翻轉 → 螺旋軌。",
      ],
    },
    {
      id: "c6", numeral: "VI", tag: "巨構", title: "摩天迴廊",
      brief: "直軌沒有落差，卻能拉長路線。蓋一座繞滿工作台的巨型迴廊。",
      goals: [
        { text: "12 件以上的閉環", test: (c) => c.closed && c.count >= 12 },
        { text: "16 件以上的閉環", test: (c) => c.closed && c.count >= 16 },
        { text: "20 件以上的閉環", test: (c) => c.closed && c.count >= 20 },
      ],
      hints: [
        "從第一關的方形迴圈出發：直軌不改變高度，只改變長度。",
        "四條邊要一樣長，路線才會繞回原點。每邊加入同樣數量的直軌。",
        "解法（20 件）：每邊「下坡 + 直軌 ×3 + 右彎」，重複四次。",
      ],
    },
  ]);

  const BADGES = Object.freeze([
    { id: "first-loop", name: "初次閉環", desc: "第一次接通循環軌道", icon: "i-cycle" },
    { id: "first-ball", name: "啟程", desc: "放出第一顆彈珠", icon: "i-marble" },
    { id: "loop-master", name: "翻轉高手", desc: "讓彈珠在閉環中通過垂直翻轉", icon: "p-loop" },
    { id: "helix-fan", name: "螺旋迷", desc: "用兩個螺旋軌接通閉環", icon: "p-helix" },
    { id: "hundred-laps", name: "百轉千迴", desc: "累計完成 100 圈循環", icon: "i-infinity" },
    { id: "flawless", name: "零失誤", desc: "連續 20 圈沒有任何掉落", icon: "i-shield" },
    { id: "architect", name: "建築師", desc: "用 16 件以上零件接通閉環", icon: "i-tower" },
    { id: "collector", name: "收藏家", desc: "一條閉環用上 6 種零件", icon: "i-gem" },
    { id: "rookie", name: "星章新秀", desc: "任一道挑戰拿到三顆星", icon: "i-star" },
    { id: "all-stars", name: "滿天星斗", desc: "六道挑戰全部三星", icon: "i-crown" },
    { id: "scholar", name: "物理學徒", desc: "答對物理學堂的一回小測驗", icon: "i-book" },
    { id: "sharer", name: "分享工坊", desc: "產生一條軌道分享連結", icon: "i-share" },
  ]);

  function blank() { return { stars: {}, badges: {}, stats: { laps: 0 } }; }

  function load() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY));
      if (!value || typeof value !== "object") return blank();
      return {
        stars: value.stars && typeof value.stars === "object" ? value.stars : {},
        badges: value.badges && typeof value.badges === "object" ? value.badges : {},
        stats: { laps: 0, ...(value.stats && typeof value.stats === "object" ? value.stats : {}) },
      };
    } catch {
      return blank();
    }
  }

  let data = load();
  const listeners = new Set();

  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage may be unavailable */ }
    for (const listener of listeners) listener(data);
  }

  window.addEventListener("storage", (event) => {
    if (event.key !== KEY) return;
    data = load();
    for (const listener of listeners) listener(data);
  });

  const bits = (mask) => [0, 1, 2].filter((index) => mask & (1 << index)).length;
  const starMask = (id) => Number.isInteger(data.stars[id]) ? data.stars[id] : 0;

  function totalStars() {
    return CHALLENGES.reduce((sum, { id }) => sum + bits(starMask(id)), 0);
  }

  function badge(id) { return BADGES.find((item) => item.id === id); }

  function icon(id) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", `${SPRITE}#${id}`);
    svg.append(use);
    return svg;
  }

  function stack() {
    let element = document.querySelector(".toast-stack");
    if (!element) {
      element = document.createElement("div");
      element.className = "toast-stack";
      element.setAttribute("role", "status");
      element.setAttribute("aria-live", "polite");
      document.body.append(element);
    }
    return element;
  }

  function toast({ label = "ATELIER", title, text = "", iconId = "i-sparkle", duration = 4200 }) {
    const item = document.createElement("div");
    item.className = "toast";
    const medal = document.createElement("span");
    medal.className = "toast-icon";
    medal.append(icon(iconId));
    const body = document.createElement("div");
    const kicker = document.createElement("p");
    kicker.className = "toast-label";
    kicker.textContent = label;
    const heading = document.createElement("p");
    heading.className = "toast-title";
    heading.textContent = title;
    body.append(kicker, heading);
    if (text) {
      const detail = document.createElement("p");
      detail.className = "toast-text";
      detail.textContent = text;
      body.append(detail);
    }
    item.append(medal, body);
    const host = stack();
    host.append(item);
    while (host.children.length > 3) host.firstElementChild.remove();
    setTimeout(() => {
      item.classList.add("is-leaving");
      item.addEventListener("animationend", () => item.remove(), { once: true });
    }, duration);
    return item;
  }

  function unlock(id, { silent = false } = {}) {
    const item = badge(id);
    if (!item || data.badges[id]) return false;
    data.badges[id] = Date.now();
    persist();
    if (!silent) toast({ label: "BADGE UNLOCKED", title: `徽章點亮：${item.name}`, text: item.desc, iconId: item.icon });
    if (id !== "all-stars") checkMeta();
    return true;
  }

  function checkMeta() {
    if (CHALLENGES.some(({ id }) => bits(starMask(id)) === 3)) unlock("rookie");
    if (CHALLENGES.every(({ id }) => bits(starMask(id)) === 3)) unlock("all-stars");
  }

  function addStars(id, mask) {
    const before = starMask(id);
    const after = before | mask;
    if (after === before) return 0;
    data.stars[id] = after;
    persist();
    checkMeta();
    return after & ~before;
  }

  function addLaps(amount) {
    data.stats.laps = (Number.isSafeInteger(data.stats.laps) ? data.stats.laps : 0) + amount;
    persist();
    if (data.stats.laps >= 100) unlock("hundred-laps");
  }

  globalThis.MarbleProgress = Object.freeze({
    CHALLENGES, BADGES, SPRITE,
    get data() { return data; },
    starMask, stars: (id) => bits(starMask(id)), totalStars,
    earned: (id) => Boolean(data.badges[id]),
    badgeCount: () => BADGES.filter(({ id }) => data.badges[id]).length,
    addStars, addLaps, unlock, toast, icon,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  });
})();
