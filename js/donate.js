(() => {
  "use strict";
  Auth.ready().then(() => {
    const me = Auth.user();
    if (!me) { location.replace("login.html"); return; }
    Auth.mountUser("#userSlot");

    const $ = (s) => document.querySelector(s);
    const D = (window.EF_CONFIG && window.EF_CONFIG.donate) || {};
    const PK = Auth.key("pack");
    const AMOUNTS = [5000, 10000, 25000, 50000, 100000];
    const MIN = 1000, MAX = 1000000;
    const METHODS = [
      { id: "card", label: "Bank kartasi", sub: "Uzcard, Humo, Visa" },
      { id: "wallet", label: "Elektron hamyon", sub: "Payme, Click" },
    ];
    const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    let amount = 10000, method = METHODS[0], busy = false;

    function calc(s) {
      const base = Math.floor(s / 1000) * 200;
      const pct = s >= 100000 ? 20 : s >= 50000 ? 10 : 0;
      const bonus = Math.round(base * pct / 100);
      return { base, pct, bonus, total: base + bonus };
    }
    function valid(s) { return Number.isFinite(s) && s >= MIN && s <= MAX; }
    function h(tag, cls, text) {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    }
    function toast(msg) {
      const t = $("#toast"); t.textContent = msg; t.classList.add("on");
      clearTimeout(toast.id); toast.id = setTimeout(() => t.classList.remove("on"), 2000);
    }
    function go(n) {
      [1, 2, 3].forEach((i) => ($("#p" + i).hidden = i !== n));
      document.querySelectorAll("#steps span").forEach((s, i) => s.classList.toggle("on", i < n));
    }
    function readPack() {
      try { return JSON.parse(localStorage.getItem(PK) || "{}") || {}; } catch { return {}; }
    }

    (D.why || []).forEach((t) => $("#why").appendChild(h("li", "", t)));

    function preview(el, s) {
      el.replaceChildren();
      if (!valid(s)) return;
      const c = calc(s);
      el.append(h("span", "", "Olasiz: "), h("b", "mono", fmt(c.total) + " coin"));
      if (c.bonus) el.append(h("small", "", ` (${fmt(c.base)} + ${fmt(c.bonus)} bonus)`));
    }

    function drawAmounts() {
      const box = $("#amounts"); box.replaceChildren();
      AMOUNTS.forEach((n) => {
        const b = h("button", "amt" + (n === amount ? " on" : ""), fmt(n) + " so'm");
        b.type = "button";
        b.onclick = () => { amount = n; $("#custom").value = ""; $("#err1").textContent = ""; drawAmounts(); };
        box.appendChild(b);
      });
      preview($("#get1"), amount);
    }
    $("#custom").addEventListener("input", () => {
      const v = parseInt($("#custom").value, 10);
      document.querySelectorAll(".amt").forEach((b) => b.classList.remove("on"));
      if (v > 0) { amount = v; preview($("#get1"), v); } else { $("#get1").replaceChildren(); }
      $("#err1").textContent = "";
    });
    $("#to2").onclick = () => {
      if (!valid(amount)) { $("#err1").textContent = `Summa ${fmt(MIN)} dan ${fmt(MAX)} so'mgacha bo'lsin`; return; }
      $("#err1").textContent = "";
      $("#sum").textContent = fmt(amount) + " so'm";
      preview($("#get2"), amount);
      drawMethods(); go(2);
    };

    function drawMethods() {
      const box = $("#methods"); box.replaceChildren();
      METHODS.forEach((m) => {
        const b = h("button", "mt" + (m === method ? " on" : ""));
        b.type = "button";
        b.append(h("b", "", m.label), h("small", "", m.sub));
        b.onclick = () => { method = m; drawMethods(); };
        box.appendChild(b);
      });
    }
    $("#back2").onclick = () => { if (!busy) go(1); };

    function drawHist() {
      const list = (readPack().dons || []).slice(-5).reverse();
      $("#histBox").hidden = !list.length;
      const ul = $("#hist"); ul.replaceChildren();
      list.forEach((d) => {
        const li = h("li");
        li.append(h("span", "", `${fmt(d.sum)} so'm`), h("b", "mono", `+${fmt(d.coins)} coin`), h("small", "", Auth.ago(d.t)));
        ul.appendChild(li);
      });
    }

    $("#pay").onclick = () => {
      if (busy || !valid(amount)) return;
      busy = true;
      const btn = $("#pay"); btn.disabled = true; btn.textContent = "To'lov tekshirilmoqda...";
      setTimeout(() => {
        const c = calc(amount), S = readPack();
        S.coins = (Number(S.coins) || 0) + c.total;
        S.donated = (Number(S.donated) || 0) + amount;
        S.dons = (Array.isArray(S.dons) ? S.dons : []).concat({ sum: amount, coins: c.total, t: Date.now() }).slice(-20);
        try { localStorage.setItem(PK, JSON.stringify(S)); } catch { toast("Saqlab bo'lmadi"); busy = false; btn.disabled = false; btn.textContent = "To'lash"; return; }
        Auth.push();
        $("#thx").textContent = `Rahmat, ${me.name}!`;
        $("#thxp").textContent = `Hisobingizga ${fmt(c.total)} coin qo'shildi. Hozirgi balans: ${fmt(S.coins)} coin.`;
        busy = false; btn.disabled = false; btn.textContent = "To'lash";
        drawHist(); go(3);
      }, 1400);
    };
    $("#again").onclick = () => go(1);

    drawAmounts(); drawHist(); go(1);
  });
})();