Auth.ready().then(() => {
  "use strict";
  if (!Auth.user()) {
    location.replace("login.html");
    return;
  }
  const $ = (s) => document.querySelector(s);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- O'yinchilar: players.js dan ---------- */
  const RAW = window.EF_PLAYERS || [];
  const tierOf = (r) =>
    r >= 100 ? "legend" : r >= 85 ? "epic" : r >= 70 ? "rare" : "common";
  const PLAYERS = RAW.map(([name, rat]) => ({
    id: name,
    name,
    rat,
    tier: tierOf(rat),
  }));
  const TIERS = {
    legend: {
      label: "LEGEND",
      w: 3,
      rank: 4,
      glow: "#ffc83d",
      colors: ["#ffd86b", "#fff3c4", "#ff9f1c", "#fff"],
    },
    epic: {
      label: "EPIC",
      w: 12,
      rank: 3,
      glow: "#b44cff",
      colors: ["#b44cff", "#e0b3ff", "#7b2cbf", "#fff"],
    },
    rare: {
      label: "RARE",
      w: 35,
      rank: 2,
      glow: "#35b6ff",
      colors: ["#35b6ff", "#a8e6ff", "#1a5aa0"],
    },
    common: {
      label: "COMMON",
      w: 50,
      rank: 1,
      glow: "#8d97a8",
      colors: ["#c8cfdb", "#8d97a8"],
    },
  };
  const BY_TIER = {};
  PLAYERS.forEach((p) => (BY_TIER[p.tier] = BY_TIER[p.tier] || []).push(p));

  const XPC = { legend: 30, epic: 12, rare: 5, common: 2 }; // karta uchun XP, yangi karta +3

  /* ---------- Holat (localStorage) ---------- */
  const KEY = Auth.key("pack");
  const fresh = () => ({
    coins: Auth.START_COINS,
    packs: 0,
    cards: 0,
    legends: 0,
    best: null,
    own: {},
  });
  let S;
  try {
    S = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || "{}"));
  } catch {
    S = fresh();
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
    } catch {}
    Auth.push();
  };

  /* ---------- Ovoz (WebAudio, fayl kerak emas) ---------- */
  let ac,
    muted = false;
  const AC = () => {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
    return ac;
  };
  function tone(f, d = 0.2, type = "sine", v = 0.12, delay = 0, slide = 0) {
    if (muted) return;
    const a = AC(),
      t = a.currentTime + delay;
    const o = a.createOscillator(),
      g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide)
      o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + d + 0.05);
  }
  function noise(d = 0.4, v = 0.08, delay = 0, f0 = 400, f1 = 4000) {
    if (muted) return;
    const a = AC(),
      t = a.currentTime + delay;
    const buf = a.createBuffer(1, a.sampleRate * d, a.sampleRate),
      data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource();
    src.buffer = buf;
    const fl = a.createBiquadFilter();
    fl.type = "bandpass";
    fl.frequency.setValueAtTime(f0, t);
    fl.frequency.exponentialRampToValueAtTime(f1, t + d);
    const g = a.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(fl).connect(g).connect(a.destination);
    src.start(t);
  }
  const sfx = {
    shake() {
      for (let i = 0; i < 12; i++)
        tone(90 + i * 22, 0.12, "sawtooth", 0.05, i * 0.12);
      noise(1.6, 0.05, 0, 200, 3000);
    },
    burst(tier) {
      noise(0.6, 0.18, 0, 800, 200);
      tone(110, 0.5, "sine", 0.3, 0, -60);
      if (tier === "legend")
        [523, 659, 784, 1047].forEach((f, i) =>
          tone(f, 0.6, "triangle", 0.1, 0.05 + i * 0.08),
        );
    },
    flip(tier) {
      noise(0.18, 0.07, 0, 600, 3000);
      const seq = {
        common: [440],
        rare: [523, 659],
        epic: [523, 659, 784],
        legend: [523, 659, 784, 1047, 1319, 1568],
      }[tier];
      seq.forEach((f, i) =>
        tone(
          f,
          tier === "legend" ? 0.7 : 0.35,
          "triangle",
          0.11,
          0.08 + i * 0.07,
        ),
      );
      if (tier === "legend")
        for (let i = 0; i < 8; i++)
          tone(2000 + Math.random() * 2000, 0.15, "sine", 0.03, 0.2 + i * 0.07);
    },
    coin() {
      tone(988, 0.1, "square", 0.05);
      tone(1319, 0.25, "square", 0.05, 0.09);
    },
    err() {
      tone(180, 0.25, "sawtooth", 0.12, 0, -90);
    },
  };

  /* ---------- Yordamchilar ---------- */
  const coinsEl = $("#coins");
  let shownCoins = 0;
  function setCoins(v, animate = true) {
    const from = shownCoins;
    S.coins = v;
    save();
    if (!animate) {
      shownCoins = v;
      coinsEl.textContent = v.toLocaleString();
      refresh();
      return;
    }
    const t0 = performance.now(),
      dur = 600;
    (function step(t) {
      const k = Math.min(1, (t - t0) / dur),
        e = 1 - Math.pow(1 - k, 3);
      shownCoins = Math.round(from + (v - from) * e);
      coinsEl.textContent = shownCoins.toLocaleString();
      if (k < 1) requestAnimationFrame(step);
    })(t0);
    refresh();
  }
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toast.id);
    toast.id = setTimeout(() => t.classList.remove("on"), 2200);
  }
  function refresh() {
    $("#b1").disabled = busy || S.coins < 100;
    $("#b10").disabled = busy || S.coins < 900;
    $("#earn").style.display = S.coins < 100 && !busy ? "flex" : "none";
    $("#sPacks").textContent = S.packs;
    $("#sCards").textContent = S.cards;
    $("#sLeg").textContent = S.legends;
    $("#sBest").textContent = S.best
      ? S.best.rat + " " + S.best.name.split(" ").pop()
      : "-";
    const owned = PLAYERS.filter((p) => S.own[p.id]).length;
    $("#colMini").textContent = owned + "/" + PLAYERS.length;
  }

  /* ---------- Pack mantig'i ---------- */
  function pickTier() {
    let r = Math.random() * 100;
    for (const k of ["legend", "epic", "rare", "common"]) {
      if ((r -= TIERS[k].w) < 0) return k;
    }
    return "common";
  }
  const pickFrom = (tier) =>
    BY_TIER[tier][Math.floor(Math.random() * BY_TIER[tier].length)];
  function pull(n) {
    const out = Array.from({ length: n }, () => pickFrom(pickTier()));
    if (n >= 10 && !out.some((p) => TIERS[p.tier].rank >= 3)) {
      out[Math.floor(Math.random() * n)] = pickFrom(
        Math.random() < 0.2 ? "legend" : "epic",
      );
    }
    return out.map((p) => {
      const c = { ...p, isNew: !S.own[p.id] };
      S.own[p.id] = (S.own[p.id] || 0) + 1;
      S.cards++;
      if (p.tier === "legend") S.legends++;
      if (!S.best || p.rat > S.best.rat) S.best = { name: p.name, rat: p.rat };
      return c;
    });
  }

  /* ---------- Karta elementi ---------- */
  function initials(name) {
    const w = name.split(" ");
    return (
      w.length > 1 ? w[0][0] + w[w.length - 1][0] : name.slice(0, 2)
    ).toUpperCase();
  }
  function cardEl(p, opts = {}) {
    const el = document.createElement("div");
    el.className = `card-wrap t-${p.tier}`;
    el.dataset.tier = p.tier;
    el.dataset.name = p.name;
    el.innerHTML = `
      <div class="card-inner">
        <div class="face back"><div class="back-ring">eF</div></div>
        <div class="face front">
          <div class="shine"></div>
          <div class="top"><b class="ovr">${p.rat}</b><i class="tier">${TIERS[p.tier].label}</i></div>
          ${p.isNew ? '<div class="new">NEW</div>' : ""}
          <div class="avatar"><span>${initials(p.name)}</span></div>
          <div class="plate ${p.name.length > 21 ? "xlong" : p.name.length > 14 ? "long" : ""}">${p.name}</div>
          <div class="bar"><u style="width:${Math.min(100, (p.rat / 111) * 100)}%"></u></div>
        </div>
      </div>`;
    if (opts.tilt !== false) {
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width,
          y = (e.clientY - r.top) / r.height;
        el.style.setProperty("--ry", (x - 0.5) * 26 + "deg");
        el.style.setProperty("--rx", (0.5 - y) * 26 + "deg");
        el.style.setProperty("--mx", x * 100 + "%");
        el.style.setProperty("--my", y * 100 + "%");
      });
      el.addEventListener("pointerleave", () => {
        el.style.setProperty("--rx", "0deg");
        el.style.setProperty("--ry", "0deg");
        el.style.setProperty("--mx", "50%");
        el.style.setProperty("--my", "0%");
      });
    }
    return el;
  }

  /* ---------- Effektlar: konfetti ---------- */
  const fx = $("#fx"),
    fctx = fx.getContext("2d");
  let parts = [],
    fxRun = false;
  function sizeCanvases() {
    for (const c of [fx, bg]) {
      c.width = innerWidth * devicePixelRatio;
      c.height = innerHeight * devicePixelRatio;
    }
  }
  function confetti(x, y, colors, count = 90, power = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2,
        s = (4 + Math.random() * 10) * power;
      parts.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 6 * power,
        g: 0.28,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 0.4,
        w: 5 + Math.random() * 7,
        h: 3 + Math.random() * 5,
        c: colors[(Math.random() * colors.length) | 0],
        life: 1,
      });
    }
    if (!fxRun) {
      fxRun = true;
      requestAnimationFrame(loopFx);
    }
  }
  function loopFx() {
    const d = devicePixelRatio;
    fctx.clearRect(0, 0, fx.width, fx.height);
    parts = parts.filter((p) => p.life > 0 && p.y < innerHeight + 40);
    for (const p of parts) {
      p.vx *= 0.99;
      p.vy += p.g;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.life -= 0.008;
      fctx.save();
      fctx.globalAlpha = Math.max(0, p.life);
      fctx.translate(p.x * d, p.y * d);
      fctx.rotate(p.rot);
      fctx.fillStyle = p.c;
      fctx.fillRect((-p.w / 2) * d, (-p.h / 2) * d, p.w * d, p.h * d);
      fctx.restore();
    }
    if (parts.length) requestAnimationFrame(loopFx);
    else {
      fxRun = false;
      fctx.clearRect(0, 0, fx.width, fx.height);
    }
  }

  /* ---------- Fon: suzuvchi zarrachalar ---------- */
  const bg = $("#bg"),
    bctx = bg.getContext("2d");
  let dots = [];
  function initDots() {
    dots = Array.from({ length: 70 }, () => ({
      x: Math.random() * innerWidth,
      y: Math.random() * innerHeight,
      r: Math.random() * 2 + 0.4,
      s: Math.random() * 0.5 + 0.1,
      a: Math.random() * 0.6 + 0.1,
    }));
  }
  function loopBg() {
    const d = devicePixelRatio;
    bctx.clearRect(0, 0, bg.width, bg.height);
    for (const p of dots) {
      p.y -= p.s;
      if (p.y < -5) {
        p.y = innerHeight + 5;
        p.x = Math.random() * innerWidth;
      }
      bctx.fillStyle = `rgba(245,197,66,${p.a})`;
      bctx.beginPath();
      bctx.arc(p.x * d, p.y * d, p.r * d, 0, 7);
      bctx.fill();
    }
    requestAnimationFrame(loopBg);
  }

  /* ---------- Flip / banner / flash ---------- */
  function flash(color) {
    const f = $("#flash");
    f.style.background = `radial-gradient(circle at 50% 50%, #fff 0%, ${color} 35%, transparent 75%)`;
    f.classList.remove("go");
    void f.offsetWidth;
    f.classList.add("go");
  }
  function banner(name) {
    const b = $("#banner");
    b.querySelector("h2").textContent = name;
    b.classList.remove("go");
    void b.offsetWidth;
    b.classList.add("go");
  }
  function flip(el) {
    if (el.classList.contains("flipped")) return;
    el.classList.add("flipped");
    const tier = el.dataset.tier,
      t = TIERS[tier];
    sfx.flip(tier);
    const r = el.getBoundingClientRect(),
      cx = r.left + r.width / 2,
      cy = r.top + r.height / 2;
    if (tier === "legend") {
      flash(t.glow);
      banner(el.dataset.name);
      confetti(cx, cy, t.colors, 160, 1.3);
      setTimeout(
        () => confetti(innerWidth / 2, innerHeight * 0.3, t.colors, 110, 1.4),
        250,
      );
    } else if (tier === "epic") confetti(cx, cy, t.colors, 60, 0.9);
    else if (tier === "rare") confetti(cx, cy, t.colors, 22, 0.6);
    updateReveal();
  }
  function updateReveal() {
    const left = document.querySelectorAll(
      "#cards .card-wrap:not(.flipped)",
    ).length;
    $("#reveal").style.display = left > 1 ? "flex" : "none";
  }
  async function revealAll() {
    const list = [
      ...document.querySelectorAll("#cards .card-wrap:not(.flipped)"),
    ].sort((a, b) => TIERS[a.dataset.tier].rank - TIERS[b.dataset.tier].rank);
    $("#reveal").style.display = "none";
    for (const el of list) {
      flip(el);
      await sleep(el.dataset.tier === "legend" ? 700 : 230);
    }
  }

  /* ---------- Pack ochish ---------- */
  let busy = false;
  const stage = $("#stage"),
    packWrap = $("#packWrap"),
    rays = $("#rays"),
    cardsEl = $("#cards");
  async function openPack(n) {
    if (busy) return;
    AC();
    const cost = n === 1 ? 100 : 900;
    if (S.coins < cost) {
      sfx.err();
      toast("Coin yetarli emas! Quiz o'ynab coin toping");
      const c = $("#coinChip");
      c.classList.remove("bump");
      void c.offsetWidth;
      c.classList.add("bump");
      return;
    }
    busy = true;
    setCoins(S.coins - cost);
    sfx.coin();
    const set = pull(n);
    S.packs++;
    save();
    refresh();
    const best = set.reduce((a, b) =>
      TIERS[b.tier].rank > TIERS[a.tier].rank ? b : a,
    );
    const tier = TIERS[best.tier];

    cardsEl.classList.remove("show");
    cardsEl.innerHTML = "";
    $("#reveal").style.display = "none";
    $("#packX").textContent = "x" + n;
    stage.style.setProperty("--pg", tier.glow);
    packWrap.classList.remove("hidden", "burst");
    void packWrap.offsetWidth;
    packWrap.classList.add("shaking");
    rays.classList.add("on");
    sfx.shake();
    await sleep(1650);
    packWrap.classList.replace("shaking", "burst");
    rays.classList.remove("on");
    flash(tier.glow);
    sfx.burst(best.tier);
    confetti(
      innerWidth / 2,
      stage.getBoundingClientRect().top + stage.offsetHeight / 2,
      tier.colors,
      50 + TIERS[best.tier].rank * 25,
      1,
    );
    await sleep(430);
    packWrap.classList.add("hidden");

    cardsEl.className = "cards show" + (n === 1 ? " single" : "");
    set.forEach((p, i) => {
      const slot = document.createElement("div");
      slot.className = "slot";
      slot.style.setProperty("--i", i);
      const c = cardEl(p);
      c.addEventListener("click", () => flip(c));
      slot.appendChild(c);
      cardsEl.appendChild(slot);
    });
    updateReveal();
    if (n === 1) $("#reveal").style.display = "none";
    const gotXP = set.reduce((a, p) => a + XPC[p.tier] + (p.isNew ? 3 : 0), 0);
    const xr = Auth.addXP(gotXP);
    toast(xr.up ? `+${gotXP} XP · Yangi daraja: ${xr.level}!` : `+${gotXP} XP`);
    Auth.mountUser("#userSlot");
    await sleep(n * 90 + 500);
    busy = false;
    refresh();
  }

  /* ---------- Kolleksiya ---------- */
  function openCollection() {
    const grid = $("#grid");
    grid.innerHTML = "";
    const owned = PLAYERS.filter((p) => S.own[p.id]).length;
    $("#colTxt").textContent = `${owned}/${PLAYERS.length}`;
    $("#progBar").style.width = "0";
    [...PLAYERS]
      .sort((a, b) => b.rat - a.rat)
      .forEach((p) => {
        const el = cardEl(p, { tilt: false });
        el.classList.add("flipped");
        if (!S.own[p.id]) el.classList.add("locked");
        else if (S.own[p.id] > 1)
          el.insertAdjacentHTML(
            "beforeend",
            `<span class="cnt">x${S.own[p.id]}</span>`,
          );
        const item = document.createElement("div");
        item.className = "col-item" + (S.own[p.id] ? "" : " locked");
        const cap = document.createElement("div");
        cap.className = "cap";
        cap.textContent = p.name;
        item.append(el, cap);
        grid.appendChild(item);
      });
    $("#modal").classList.add("on");
    requestAnimationFrame(
      () => ($("#progBar").style.width = (owned / PLAYERS.length) * 100 + "%"),
    );
  }

  /* ---------- Hodisalar ---------- */
  $("#b1").onclick = () => openPack(1);
  $("#b10").onclick = () => openPack(10);
  $("#reveal").onclick = revealAll;
  $("#colBtn").onclick = openCollection;
  $("#close").onclick = () => $("#modal").classList.remove("on");
  $("#modal").addEventListener("click", (e) => {
    if (e.target.id === "modal") e.target.classList.remove("on");
  });
  $("#snd").onclick = () => {
    muted = !muted;
    $("#snd").textContent = "Ovoz: " + (muted ? "ochiq emas" : "yoq");
    if (!muted) sfx.coin();
  };
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") $("#modal").classList.remove("on");
    if ($("#modal").classList.contains("on")) return;
    if (e.key === "1") openPack(1);
    else if (e.key === "2") openPack(10);
    else if (e.code === "Space") {
      e.preventDefault();
      if ($("#reveal").style.display === "flex") revealAll();
    }
  });
  addEventListener("resize", () => {
    sizeCanvases();
    initDots();
  });
  /* Quiz sahifasida yutilgan coinlar bilan sinxronlash */
  addEventListener("storage", (e) => {
    if (e.key !== KEY || !e.newValue || busy) return;
    try {
      const n = JSON.parse(e.newValue);
      if (typeof n.coins === "number" && n.coins !== S.coins) {
        S.coins = n.coins;
        shownCoins = n.coins;
        coinsEl.textContent = n.coins.toLocaleString();
        refresh();
      }
    } catch {}
  });
  addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });

  /* ---------- Start ---------- */
  Auth.mountUser("#userSlot");
  sizeCanvases();
  initDots();
  loopBg();
  shownCoins = S.coins;
  setCoins(S.coins, false);
  console.log(`Jami o'yinchilar: ${PLAYERS.length}`);
});
