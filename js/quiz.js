Auth.ready().then(() => {
  "use strict";
  if (!Auth.user()) {
    location.replace("login.html");
    return;
  }
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const hash = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };

  /* ---------- Savollar ---------- */
  const ALL = (window.EF_QUESTIONS || []).map((q) => ({ ...q, id: hash(q.q) }));
  const BY = { e: [], m: [], h: [] };
  ALL.forEach((q) => BY[q.lv].push(q));

  const LV = {
    e: {
      name: "Oson",
      time: 20,
      base: 15,
      speed: 5,
      perfect: 100,
      c: "#7dff9a",
    },
    m: {
      name: "O'rta",
      time: 16,
      base: 30,
      speed: 10,
      perfect: 200,
      c: "#ffd23d",
    },
    h: {
      name: "Qiyin",
      time: 14,
      base: 60,
      speed: 20,
      perfect: 400,
      c: "#ff5d73",
    },
    x: {
      name: "Aralash",
      time: 16,
      base: 0,
      speed: 0,
      perfect: 250,
      c: "#6bd3ff",
    },
  };
  const COST = { fifty: 30, skip: 40 };
  const ROUND = 10;
  const XPQ = { e: 10, m: 20, h: 40, perfect: 50 }; // to'g'ri javob uchun XP
  function xpGain(n) {
    const r = Auth.addXP(n);
    if (r.up) toast("Yangi daraja: " + r.level + "!");
    Auth.mountUser("#userSlot");
  }

  /* ---------- Saqlash (coin Pack sahifasi bilan umumiy) ---------- */
  const PK = Auth.key("pack"),
    QK = Auth.key("quiz");
  const freshP = () => ({
    coins: Auth.START_COINS,
    packs: 0,
    cards: 0,
    legends: 0,
    best: null,
    own: {},
  });
  const freshQ = () => ({
    seen: { e: [], m: [], h: [] },
    best: {},
    played: 0,
    answered: 0,
    correct: 0,
    bestStreak: 0,
    earned: 0,
  });
  const loadP = () => {
    try {
      return Object.assign(
        freshP(),
        JSON.parse(localStorage.getItem(PK) || "{}"),
      );
    } catch {
      return freshP();
    }
  };
  const saveP = (o) => {
    try {
      localStorage.setItem(PK, JSON.stringify(o));
    } catch {}
    Auth.push();
  };
  const coins = () => loadP().coins;
  function addCoins(n) {
    const o = loadP();
    o.coins = Math.max(0, o.coins + n);
    saveP(o);
    return o.coins;
  }
  let Q;
  try {
    Q = Object.assign(freshQ(), JSON.parse(localStorage.getItem(QK) || "{}"));
    Q.seen = Object.assign({ e: [], m: [], h: [] }, Q.seen);
  } catch {
    Q = freshQ();
  }
  const saveQ = () => {
    try {
      localStorage.setItem(QK, JSON.stringify(Q));
    } catch {}
    Auth.push();
  };

  /* ---------- Ovoz ---------- */
  let ac,
    muted = false;
  try {
    muted = localStorage.getItem("efquiz.mute") === "1";
  } catch {}
  const AC = () => {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
    return ac;
  };
  function tone(f, d = 0.2, type = "sine", v = 0.1, delay = 0, slide = 0) {
    if (muted) return;
    try {
      const a = AC(),
        t = a.currentTime + delay,
        o = a.createOscillator(),
        g = a.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      if (slide)
        o.frequency.exponentialRampToValueAtTime(
          Math.max(30, f + slide),
          t + d,
        );
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + d + 0.05);
    } catch {}
  }
  const sfx = {
    ok() {
      [659, 784, 988].forEach((f, i) =>
        tone(f, 0.22, "triangle", 0.12, i * 0.07),
      );
    },
    bad() {
      tone(160, 0.4, "sawtooth", 0.11, 0, -80);
    },
    tick() {
      tone(880, 0.05, "square", 0.035);
    },
    coin() {
      tone(988, 0.1, "square", 0.04);
      tone(1319, 0.22, "square", 0.04, 0.09);
    },
    win() {
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) =>
        tone(f, 0.5, "triangle", 0.11, i * 0.09),
      );
    },
    click() {
      tone(620, 0.05, "square", 0.03);
    },
  };

  /* ---------- Konfetti ---------- */
  const fx = $("#fx"),
    fctx = fx.getContext("2d");
  let parts = [],
    fxRun = false;
  const sizeFx = () => {
    fx.width = innerWidth * devicePixelRatio;
    fx.height = innerHeight * devicePixelRatio;
  };
  function confetti(x, y, count = 80, power = 1) {
    const colors = ["#c6ff3d", "#19e6a1", "#ffc83d", "#ffffff", "#6bd3ff"];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2,
        s = (4 + Math.random() * 10) * power;
      parts.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 6 * power,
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
      p.vy += 0.28;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.life -= 0.009;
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

  /* ---------- Yordamchilar ---------- */
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toast.id);
    toast.id = setTimeout(() => t.classList.remove("on"), 2200);
  }
  let shown = 0;
  function drawCoins(animate = true) {
    const to = coins(),
      from = shown,
      el = $("#coins");
    if (!animate || from === to) {
      shown = to;
      el.textContent = to.toLocaleString();
      return;
    }
    const t0 = performance.now();
    (function step(t) {
      const k = Math.min(1, (t - t0) / 500),
        e = 1 - Math.pow(1 - k, 3);
      shown = Math.round(from + (to - from) * e);
      el.textContent = shown.toLocaleString();
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  function view(id) {
    $$(".view").forEach((v) => v.classList.toggle("on", v.id === id));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- Lobby ---------- */
  function renderLobby() {
    drawCoins(false);
    $("#heroP").textContent =
      `${ALL.length} ta savol, 3 daraja. Har to'g'ri javob uchun coin yutasiz, coinni Pack sahifasida ishlatasiz.`;
    $("#levels").innerHTML = ["e", "m", "h", "x"]
      .map((k) => {
        const L = LV[k],
          pool = k === "x" ? ALL.length : BY[k].length,
          best = Q.best[k];
        const li =
          k === "x"
            ? [
                "4 oson + 3 o'rta + 3 qiyin",
                "Vaqt: savolga qarab",
                "Coin: daraja bo'yicha",
                `Mukammal: +${L.perfect} coin`,
              ]
            : [
                `${ROUND} savol`,
                `Vaqt: ${L.time} soniya`,
                `+${L.base} coin har to'g'ri javobga`,
                `Mukammal: +${L.perfect} coin`,
              ];
        return `<button class="lvl" data-k="${k}" style="--c:${L.c}">
        <span class="lvl-tag">${L.name}</span>
        <strong class="lvl-num">${pool}</strong><span class="lvl-sub">savol bazada</span>
        <ul>${li.map((t) => `<li>${t}</li>`).join("")}</ul>
        <span class="lvl-best">${best != null ? "Rekord: " + best + "/" + ROUND : "Hali o'ynalmagan"}</span>
        <span class="lvl-go">Boshlash</span></button>`;
      })
      .join("");
    $("#stPlayed").textContent = Q.played;
    $("#stAcc").textContent =
      (Q.answered ? Math.round((Q.correct / Q.answered) * 100) : 0) + "%";
    $("#stStreak").textContent = Q.bestStreak;
    $("#stEarned").textContent = Q.earned.toLocaleString();
  }

  /* ---------- Savol tanlash ---------- */
  function pick(lv, n, exclude = new Set()) {
    const pool = BY[lv].filter((q) => !exclude.has(q.id));
    const unseen = shuffle(pool.filter((q) => !Q.seen[lv].includes(q.id)));
    let take;
    if (unseen.length >= n) take = unseen.slice(0, n);
    else {
      const rest = shuffle(pool.filter((q) => !unseen.includes(q)));
      take = unseen.concat(rest).slice(0, n);
      Q.seen[lv] = unseen.map((q) => q.id); // aylana boshlandi
    }
    take.forEach((q) => {
      if (!Q.seen[lv].includes(q.id)) Q.seen[lv].push(q.id);
    });
    saveQ();
    return take;
  }
  const prep = (q) => ({
    ...q,
    opts: shuffle(q.o.map((t, i) => ({ t, ok: i === 0 }))),
  });

  /* ---------- Raund ---------- */
  let R = null,
    token = 0;
  function startRound(mode) {
    const qs =
      mode === "x"
        ? [...pick("e", 4), ...pick("m", 3), ...pick("h", 3)]
        : pick(mode, ROUND);
    R = {
      mode,
      qs: qs.map(prep),
      i: 0,
      xp: 0,
      correct: 0,
      streak: 0,
      maxStreak: 0,
      base: 0,
      speed: 0,
      sbonus: 0,
      spent: 0,
      net: 0,
      log: [],
      wrong: [],
      locked: false,
    };
    view("game");
    show();
  }
  function renderDots() {
    $("#dots").innerHTML = R.qs
      .map(
        (_, i) =>
          `<i class="${R.log[i] === 1 ? "r" : R.log[i] === 0 ? "w" : i === R.i ? "cur" : ""}"></i>`,
      )
      .join("");
  }
  function updateLive() {
    $("#liveNet").textContent = (R.net >= 0 ? "+" : "") + R.net;
    $("#streakPill").style.display = R.streak >= 2 ? "" : "none";
    $("#streakN").textContent = "x" + R.streak;
    drawCoins();
  }
  function show() {
    const q = R.qs[R.i],
      L = LV[q.lv];
    R.locked = false;
    R.hidden = false;
    R.adv = false;
    token++;
    $("#qText").textContent = q.q;
    const b = $("#lvBadge");
    b.textContent = L.name;
    b.style.setProperty("--c", L.c);
    $("#qNum").textContent = `${R.i + 1}/${R.qs.length}`;
    renderDots();
    $("#opts").innerHTML = q.opts
      .map(
        (_, i) =>
          `<button class="opt" data-i="${i}"><i>${"ABCD"[i]}</i><span></span></button>`,
      )
      .join("");
    $$("#opts .opt").forEach((el, i) => {
      el.querySelector("span").textContent = q.opts[i].t;
      el.onclick = () => answer(i);
    });
    const fb = $("#fb");
    fb.textContent = "";
    fb.className = "fb";
    $("#next").classList.remove("on");
    const card = $("#qcard");
    card.classList.remove("shake", "pop");
    void card.offsetWidth;
    card.classList.add("pop");
    updateLifelines();
    updateLive();
    startTimer(L.time);
  }

  /* ---------- Taymer ---------- */
  let tmr = null,
    tLeft = 0,
    tTotal = 1,
    tLast = 0,
    tickAt = 99;
  const stopTimer = () => {
    clearInterval(tmr);
    tmr = null;
  };
  function drawTimer() {
    const f = Math.max(0, tLeft / tTotal),
      bar = $("#timeBar");
    bar.style.width = f * 100 + "%";
    bar.parentElement.classList.toggle("low", f < 0.34);
    $("#timeTxt").textContent = Math.ceil(tLeft);
  }
  function startTimer(sec) {
    stopTimer();
    tTotal = sec;
    tLeft = sec;
    tLast = performance.now();
    tickAt = 99;
    drawTimer();
    tmr = setInterval(() => {
      const n = performance.now();
      if (!document.hidden) tLeft -= (n - tLast) / 1000;
      tLast = n;
      if (tLeft <= 0) {
        tLeft = 0;
        drawTimer();
        stopTimer();
        answer(-1);
        return;
      }
      drawTimer();
      const c = Math.ceil(tLeft);
      if (c <= 5 && c !== tickAt) {
        tickAt = c;
        sfx.tick();
      }
    }, 100);
  }

  /* ---------- Javob ---------- */
  function gain(n) {
    addCoins(n);
    R.net += n;
  }
  function answer(idx) {
    if (!R || R.locked) return;
    R.locked = true;
    stopTimer();
    const q = R.qs[R.i],
      L = LV[q.lv];
    const right = idx >= 0 && q.opts[idx].ok;
    const frac = tLeft / tTotal;
    $$("#opts .opt").forEach((b, i) => {
      b.disabled = true;
      if (q.opts[i].ok) b.classList.add("ok");
      else if (i === idx) b.classList.add("bad");
      else b.classList.add("dim");
    });
    const fb = $("#fb"),
      card = $("#qcard");
    if (right) {
      R.correct++;
      R.streak++;
      R.maxStreak = Math.max(R.maxStreak, R.streak);
      const speed = frac > 0.5 ? L.speed : 0;
      const sb =
        R.streak >= 3
          ? Math.round(L.base * 0.1 * (Math.min(R.streak, 7) - 2))
          : 0;
      R.base += L.base;
      R.speed += speed;
      R.sbonus += sb;
      R.xp += XPQ[q.lv];
      xpGain(XPQ[q.lv]);
      const g = L.base + speed + sb;
      gain(g);
      fb.className = "fb good";
      fb.textContent =
        `To'g'ri! +${g} coin` +
        (speed ? `  (tezlik +${speed})` : "") +
        (sb ? `  (seriya +${sb})` : "");
      const f = document.createElement("div");
      f.className = "floaty";
      f.textContent = "+" + g;
      card.appendChild(f);
      setTimeout(() => f.remove(), 1300);
      sfx.ok();
      sfx.coin();
      const r = card.getBoundingClientRect();
      confetti(r.left + r.width - 60, r.top + 40, 36, 0.6);
    } else {
      R.streak = 0;
      R.wrong.push({ q: q.q, a: q.opts.find((o) => o.ok).t });
      fb.className = "fb bad";
      fb.textContent = idx === -1 ? "Vaqt tugadi!" : "Noto'g'ri javob";
      sfx.bad();
      card.classList.remove("pop");
      void card.offsetWidth;
      card.classList.add("shake");
    }
    R.log[R.i] = right ? 1 : 0;
    renderDots();
    updateLive();
    updateLifelines();
    const nb = $("#next");
    nb.firstChild.textContent =
      R.i === R.qs.length - 1 ? "Natijani ko'rish " : "Keyingisi ";
    nb.classList.add("on");
    const t = token;
    R.auto = setTimeout(
      () => {
        if (t === token) next();
      },
      right ? 1600 : 2600,
    );
  }
  function next() {
    if (!R || !R.locked || R.adv) return;
    R.adv = true;
    clearTimeout(R.auto);
    R.i++;
    if (R.i >= R.qs.length) finish();
    else show();
  }

  /* ---------- Yordamlar ---------- */
  function updateLifelines() {
    const c = coins();
    $("#ll50").disabled = !R || R.locked || R.hidden || c < COST.fifty;
    $("#llSkip").disabled = !R || R.locked || c < COST.skip;
  }
  function use50() {
    if (!R || R.locked || R.hidden || coins() < COST.fifty) return;
    addCoins(-COST.fifty);
    R.spent += COST.fifty;
    R.net -= COST.fifty;
    R.hidden = true;
    const q = R.qs[R.i],
      btns = $$("#opts .opt");
    shuffle(q.opts.map((o, i) => i).filter((i) => !q.opts[i].ok))
      .slice(0, 2)
      .forEach((i) => {
        btns[i].classList.add("hid");
        btns[i].disabled = true;
      });
    sfx.click();
    updateLive();
    updateLifelines();
  }
  function useSkip() {
    if (!R || R.locked || coins() < COST.skip) return;
    const q = R.qs[R.i];
    const repl = pick(q.lv, 1, new Set(R.qs.map((x) => x.id)));
    if (!repl.length) return toast("Almashtirish uchun savol qolmadi");
    addCoins(-COST.skip);
    R.spent += COST.skip;
    R.net -= COST.skip;
    R.qs[R.i] = prep(repl[0]);
    sfx.click();
    show();
  }

  /* ---------- Natija ---------- */
  function finish() {
    stopTimer();
    const n = R.qs.length,
      perfect = R.correct === n;
    let pb = 0;
    if (perfect) {
      pb = LV[R.mode].perfect;
      gain(pb);
      R.xp += XPQ.perfect;
      xpGain(XPQ.perfect);
    }
    Q.played++;
    Q.answered += n;
    Q.correct += R.correct;
    Q.bestStreak = Math.max(Q.bestStreak, R.maxStreak);
    Q.earned += Math.max(0, R.net);
    Q.best[R.mode] = Math.max(Q.best[R.mode] || 0, R.correct);
    saveQ();

    const pct = R.correct / n;
    const rank =
      pct === 1
        ? "Afsona"
        : pct >= 0.8
          ? "Yulduz futbolchi"
          : pct >= 0.6
            ? "Asosiy tarkib"
            : pct >= 0.4
              ? "Zaxira o'yinchi"
              : "Yangi boshlovchi";
    $("#resKick").textContent = LV[R.mode].name + " daraja";
    $("#resRank").textContent = rank;
    $("#resOf").textContent = "/" + n;
    $("#resNet").textContent = (R.net >= 0 ? "+" : "") + R.net;
    const rows = [
      ["To'g'ri javoblar", `+${R.base}`],
      ["Tezlik bonusi", `+${R.speed}`],
      ["Seriya bonusi", `+${R.sbonus}`],
      ["Mukammal raund", `+${pb}`],
      ["Yordamlar", `-${R.spent}`, "neg"],
      ["Tajriba (XP)", `+${R.xp}`],
      ["Eng uzun seriya", `x${R.maxStreak}`, "muted"],
    ];
    $("#resRows").innerHTML = rows
      .map(([a, b, c]) => `<li class="${c || ""}">${a}<b>${b}</b></li>`)
      .join("");
    const wl = $("#wrongList");
    wl.innerHTML = "";
    R.wrong.forEach((w) => {
      const li = document.createElement("li"),
        a = document.createElement("span");
      li.textContent = w.q;
      a.textContent = "To'g'ri javob: " + w.a;
      li.appendChild(a);
      wl.appendChild(li);
    });
    const det = $("#resWrong");
    det.style.display = R.wrong.length ? "" : "none";
    det.open = false;
    view("result");
    // son animatsiyasi
    const sc = $("#resScore");
    let k = 0;
    sc.textContent = 0;
    const iv = setInterval(() => {
      sc.textContent = ++k;
      if (k >= R.correct) clearInterval(iv);
    }, 90);
    drawCoins();
    if (pct >= 0.7) {
      sfx.win();
      setTimeout(
        () =>
          confetti(
            innerWidth / 2,
            innerHeight * 0.3,
            perfect ? 220 : 120,
            perfect ? 1.5 : 1,
          ),
        250,
      );
    } else sfx.coin();
  }

  /* ---------- Hodisalar ---------- */
  $("#levels").addEventListener("click", (e) => {
    const b = e.target.closest(".lvl");
    if (!b) return;
    try {
      AC();
    } catch {}
    sfx.click();
    startRound(b.dataset.k);
  });
  $("#ll50").onclick = use50;
  $("#llSkip").onclick = useSkip;
  $("#next").onclick = next;
  $("#quit").onclick = () => {
    if (!confirm("Raundni tark etasizmi? Yutgan coinlaringiz saqlanadi."))
      return;
    clearTimeout(R && R.auto);
    stopTimer();
    token++;
    R = null;
    renderLobby();
    view("lobby");
  };
  $("#again").onclick = () => startRound(R.mode);
  $("#toLobby").onclick = () => {
    R = null;
    renderLobby();
    view("lobby");
  };
  const setSnd = () =>
    ($("#snd").textContent = "Ovoz: " + (muted ? "ochiq emas" : "yoq"));
  $("#snd").onclick = () => {
    muted = !muted;
    setSnd();
    try {
      localStorage.setItem("efquiz.mute", muted ? "1" : "0");
    } catch {}
    if (!muted) sfx.coin();
  };
  addEventListener("keydown", (e) => {
    if (!R || !$("#game").classList.contains("on")) return;
    const k = e.key.toLowerCase(),
      map = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 };
    if (k in map && !R.locked) {
      const b = $$("#opts .opt")[map[k]];
      if (b && !b.disabled) answer(map[k]);
    } else if ((k === "enter" || k === " ") && R.locked) {
      e.preventDefault();
      next();
    }
  });
  addEventListener("storage", (e) => {
    if (e.key === PK) {
      drawCoins();
      if (R) updateLifelines();
    }
  });
  addEventListener("pageshow", (e) => {
    if (e.persisted) {
      drawCoins(false);
    }
  });
  addEventListener("resize", sizeFx);

  Auth.mountUser("#userSlot");
  sizeFx();
  setSnd();
  renderLobby();
});
