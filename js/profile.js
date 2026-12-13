(() => {
  "use strict";
  Auth.ready().then(() => {
    const me = Auth.user();
    if (!me) { location.replace("login.html"); return; }
    Auth.mountUser("#userSlot");

    const $ = (s) => document.querySelector(s);
    const fmt = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "{}") || {}; } catch { return {}; } };
    const h = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    function toast(msg) {
      const t = $("#toast"); t.textContent = msg; t.classList.add("on");
      clearTimeout(toast.id); toast.id = setTimeout(() => t.classList.remove("on"), 2000);
    }

    function draw() {
      const u = Auth.user(), p = read(Auth.key("pack")), q = read(Auth.key("quiz"));
      const xp = u.xp || 0, pr = Auth.progress(xp);

      const head = $("#head"); head.replaceChildren();
      const who = h("div", "who");
      who.append(h("h1", "", u.name), h("p", "", `${pr.level}-daraja · ${fmt(xp)} XP`));
      const bar = h("div", "bar"), fill = h("i"); fill.style.width = pr.pct.toFixed(1) + "%"; bar.appendChild(fill);
      who.append(bar, h("small", "", `Keyingi darajagacha ${fmt(pr.need)} XP`));
      head.append(Auth.avatar(u.name, "xl"), who);

      const total = (window.EF_PLAYERS || []).length;
      const owned = Object.keys(p.own || {}).filter((x) => p.own[x]).length;
      const ans = q.answered || 0, acc = ans ? Math.round(((q.correct || 0) / ans) * 100) : 0;
      const items = [
        ["Coin", fmt(p.coins)],
        ["Ochilgan pack", fmt(p.packs)],
        ["Kolleksiya", total ? `${owned} / ${total}` : String(owned)],
        ["Legend kartalar", fmt(p.legends)],
        ["Quiz o'yinlari", fmt(q.played)],
        ["To'g'ri javoblar", ans ? `${acc}%` : "-"],
        ["Eng uzun seriya", fmt(q.bestStreak)],
        ["Quizdan topilgan", fmt(q.earned)],
      ];
      const grid = $("#stats"); grid.replaceChildren();
      items.forEach(([k, v]) => { const d = h("div", "st"); d.append(h("small", "", k), h("b", "mono", v)); grid.appendChild(d); });

      const info = $("#info"); info.replaceChildren();
      [
        ["Foydalanuvchi nomi", u.name],
        ["Akkaunt ochilgan", u.created ? new Date(u.created).toLocaleDateString("uz-UZ") : "-"],
        ["Saqlash", Auth.online ? "Onlayn (serverda)" : "Faqat shu brauzerda"],
      ].forEach(([k, v]) => { info.append(h("dt", "", k), h("dd", "", v)); });
    }

    ["#old", "#new1", "#new2"].forEach((s) => Auth.eye($(s)));
    $("#logout").onclick = () => Auth.logout();

    let busy = false;
    $("#pwForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      const msg = $("#msg"), o = $("#old").value, n = $("#new1").value, n2 = $("#new2").value;
      msg.className = "msg";
      if (!o) { msg.textContent = "Hozirgi parolni kiriting"; return; }
      if (n.length < Auth.MIN_PW) { msg.textContent = `Yangi parol kamida ${Auth.MIN_PW} ta belgi bo'lsin`; return; }
      if (n !== n2) { msg.textContent = "Yangi parollar bir xil emas"; return; }
      busy = true; $("#save").disabled = true; $("#save").textContent = "Kuting...";
      const r = await Auth.changePassword(o, n);
      busy = false; $("#save").disabled = false; $("#save").textContent = "Saqlash";
      if (!r.ok) { msg.textContent = r.err; return; }
      $("#pwForm").reset();
      document.querySelectorAll(".eye").forEach((b) => { const i = b.previousElementSibling; if (i.type === "text") b.click(); });
      msg.className = "msg ok"; msg.textContent = "Parol o'zgartirildi";
      toast("Parol o'zgartirildi");
    });

    draw();
    addEventListener("pageshow", (e) => { if (e.persisted) draw(); });
  });
})();