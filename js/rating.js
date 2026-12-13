(() => {
  "use strict";
  if (!Auth.user()) { location.replace("login.html"); return; }
  Auth.mountUser("#userSlot");

  const SORTS = {
    xp: { label: "XP", unit: "XP", get: (r) => r.xp },
    owned: { label: "Kolleksiya", unit: "karta", get: (r) => r.owned },
    quizzes: { label: "Quiz", unit: "raund", get: (r) => r.quizzes },
  };
  let sort = "xp", token = 0;

  const $ = (s) => document.querySelector(s);
  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const num = (n) => Number(n).toLocaleString("en");
  const meta = (r) => `${r.level}-daraja · ${r.packs} pack · ${r.quizzes} quiz`;
  function nameEl(r, cls) {
    const n = h("span", cls, r.name);
    if (r.me) n.append(" (siz)");
    return n;
  }
  function clear() { ["#me", "#podium", "#board"].forEach((s) => $(s).replaceChildren()); }
  function state(text, bad) {
    const s = $("#state"); s.textContent = text || ""; s.className = "state" + (bad ? " bad" : "");
  }

  function renderSorts() {
    const box = $("#sorts"); box.replaceChildren();
    Object.entries(SORTS).forEach(([k, s]) => {
      const b = h("button", k === sort ? "on" : "", s.label);
      b.type = "button";
      b.onclick = () => { sort = k; render(); };
      box.appendChild(b);
    });
  }

  async function render() {
    const my = ++token, S = SORTS[sort];
    renderSorts();
    $("#rtNote").textContent = Auth.online
      ? "Reyting barcha onlayn o'yinchilar o'rtasida. Eng yaxshi 100 tasi ko'rsatiladi."
      : "Server ulanmagan (lokal rejim): reytingda faqat shu qurilmadagi akkauntlar bor. Hamma o'yinchilar bir-birini ko'rishi uchun serverni ulang (SOZLASH.md).";
    state("Yuklanmoqda...");
    let data;
    try { data = await Auth.board(sort); }
    catch (e) {
      if (my !== token) return;
      clear(); state("Reytingni yuklab bo'lmadi: " + (e.message || e.code), true); return;
    }
    if (my !== token) return;
    state("");
    clear();

    const rows = data.rows.sort((a, b) => S.get(b) - S.get(a) || b.xp - a.xp || a.name.localeCompare(b.name));
    if (!rows.length) { state("Hali hech kim yo'q."); return; }
    const myIdx = rows.findIndex((r) => r.me);
    const me = myIdx >= 0 ? rows[myIdx] : data.mine;

    /* Sizning o'rningiz */
    if (me) {
      const mc = $("#me"), pr = Auth.progress(me.xp);
      const left = h("div", "me-main");
      left.append(Auth.avatar(me.name, "big"));
      const info = h("div", "me-info");
      info.append(h("b", "", me.name),
        h("span", "", `${myIdx >= 0 ? myIdx + 1 + "-o'rin" : rows.length + "+ o'rin"} · ${num(S.get(me))} ${S.unit} · ${me.level}-daraja`));
      left.appendChild(info);
      const right = h("div", "me-next");
      let line = "";
      if (myIdx === 0) line = "Siz birinchisiz!";
      else if (myIdx > 0) line = `Yuqoridagi o'ringacha: ${num(S.get(rows[myIdx - 1]) - S.get(me) + 1)} ${S.unit}`;
      else line = `Top ${rows.length} ga kirish uchun: ${num(Math.max(1, S.get(rows[rows.length - 1]) - S.get(me) + 1))} ${S.unit}`;
      const bar = h("div", "xpbar"), fill = h("i"); fill.style.width = pr.pct + "%"; bar.appendChild(fill);
      right.append(h("span", "", line), bar, h("small", "", `${me.level + 1}-darajagacha ${num(pr.need)} XP`));
      mc.append(left, right);
    }

    /* Podium: 2-chi, 1-chi, 3-chi */
    const pod = $("#podium");
    const order = rows.length >= 3 ? [[1, "p2"], [0, "p1"], [2, "p3"]] : rows.length === 2 ? [[0, "p1"], [1, "p2"]] : [[0, "p1"]];
    pod.style.gridTemplateColumns = `repeat(${order.length}, minmax(0, 1fr))`;
    pod.style.maxWidth = rows.length < 3 ? rows.length * 320 + "px" : "";
    pod.style.marginInline = rows.length < 3 ? "auto" : "";
    order.forEach(([i, cls]) => {
      const r = rows[i]; if (!r) return;
      const c = h("div", `pod ${cls}${r.me ? " me" : ""}`);
      c.append(h("span", "medal", String(i + 1)), Auth.avatar(r.name, "xl"), nameEl(r, "pn"),
        h("strong", "pv mono", `${num(S.get(r))} ${S.unit}`), h("small", "", meta(r)));
      pod.appendChild(c);
    });

    /* Ro'yxat 4-o'rindan */
    const bd = $("#board");
    rows.slice(3).forEach((r, k) => {
      const row = h("div", "row" + (r.me ? " me" : ""));
      const info = h("div", "ri");
      info.append(nameEl(r, "rn"), h("small", "", meta(r)));
      const val = h("div", "rv");
      val.append(h("b", "mono", `${num(S.get(r))} ${S.unit}`), h("small", "", Auth.ago(r.last)));
      row.append(h("span", "rk", String(k + 4)), Auth.avatar(r.name), info, val);
      bd.appendChild(row);
    });
  }

  Auth.ready().then(render);
  addEventListener("storage", render);
})();