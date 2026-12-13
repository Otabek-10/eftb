/* Akkaunt tizimi. Hamma sahifalar ulanadi.
   Onlayn rejim (Vercel serveri /api/ef yoki Firebase): akkaunt, coin, kolleksiya, XP serverda saqlanadi.
   Lokal rejim (server yo'q): hammasi shu brauzerning localStorage'ida. */
(() => {
  "use strict";
  const AK = "ef.accounts", SK = "ef.session";
  const START_COINS = 1000, MIN_PW = 6;
  const online = !!(window.Cloud && Cloud.enabled);

  const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const accounts = () => read(AK, {});
  const norm = (n) => String(n || "").trim().toLowerCase();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const NAME_RE = /^[a-zA-Z0-9_.]{3,16}$/;

  /* ---------- Daraja / XP ---------- */
  const level = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 40)) + 1;
  function progress(xp) {
    const L = level(xp), cur = 40 * (L - 1) ** 2, nxt = 40 * L ** 2;
    return { level: L, pct: Math.min(100, ((xp - cur) / (nxt - cur)) * 100), need: nxt - xp };
  }

  /* ---------- Sessiya ---------- */
  function id() {
    let k = null;
    try { k = localStorage.getItem(SK); } catch {}
    return k && accounts()[k] ? k : null;
  }
  function user() {
    const k = id();
    return k ? Object.assign({ id: k }, accounts()[k]) : null;
  }
  const setSession = (k) => { try { localStorage.setItem(SK, k); } catch {} };
  const key = (kind) => `ef.${kind}.${id() || "guest"}`;
  const names = () => Object.values(accounts()).map((a) => a.name);

  /* ---------- Xato matnlari ---------- */
  function cloudErr(e) {
    const c = e && e.code, m = (e && e.message) || "";
    if (c === "NETWORK") return "Internetga ulanib bo'lmadi. Qayta urinib ko'ring";
    if (c === "EMAIL_EXISTS" || c === "ALREADY_EXISTS") return "Bu nom band, boshqasini tanlang";
    if (c === "WEAK_PASSWORD") return `Parol kamida ${MIN_PW} ta belgi bo'lsin`;
    if (["EMAIL_NOT_FOUND", "INVALID_PASSWORD", "INVALID_LOGIN_CREDENTIALS"].includes(c)) return "Nom yoki parol noto'g'ri";
    if (c === "TOO_MANY_ATTEMPTS_TRY_LATER") return "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring";
    if (c === "OPERATION_NOT_ALLOWED") return "Firebase'da Email/Parol orqali kirish yoqilmagan (SOZLASH.md)";
    if (c === "INVALID_TOKEN") return "Sessiya tugagan. Chiqib, qayta kiring";
    if (c === "SUSPICIOUS") return "XP juda tez oshdi, server rad etdi";
    if (c === "PERMISSION_DENIED") return "Server ruxsat bermadi. Firestore qoidalarini tekshiring (SOZLASH.md)";
    if (/api key/i.test(m)) return "Firebase kaliti noto'g'ri (js/config.js)";
    return "Xatolik: " + (m || c || "noma'lum");
  }

  /* ---------- Lokal rejim: parol xeshi ---------- */
  async function hashPw(name, pw) {
    const s = "ef|" + norm(name) + "|" + pw;
    try {
      if (window.crypto && crypto.subtle) {
        const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
        return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
      }
    } catch {}
    let h = 5381;
    for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
    return "f" + (h >>> 0).toString(16);
  }

  /* ---------- Onlayn: token, sinxronlash ---------- */
  async function token(k) {
    const a = accounts(), c = a[k].cloud, before = c.idToken;
    const t = await Cloud.fresh(c);
    if (t !== before) write(AK, a);
    return t;
  }
  const revKey = (k) => `ef.rev.${k}`;
  const rev = (k) => Number(localStorage.getItem(revKey(k))) || 0;

  function localRow(k, a) {
    const p = read(`ef.pack.${k}`, {}), q = read(`ef.quiz.${k}`, {}), xp = a[k].xp || 0;
    return {
      id: k, name: a[k].name, xp, level: level(xp), packs: p.packs || 0,
      owned: Object.keys(p.own || {}).filter((x) => p.own[x]).length,
      quizzes: q.played || 0, last: a[k].last || a[k].created || 0, me: k === id(),
    };
  }

  let timer = null, dirty = false;
  function push() {
    if (!online || !id()) return;
    try { localStorage.setItem(revKey(id()), String(Date.now())); } catch {}
    dirty = true; clearTimeout(timer); timer = setTimeout(() => flush(false).catch(() => {}), 1500);
  }
  async function flush(keep) {
    const k = id(); if (!online || !k || !dirty) return;
    const a = accounts(), acc = a[k]; if (!acc || !acc.cloud) return;
    dirty = false; clearTimeout(timer);
    try {
      const tok = await token(k), uid = acc.cloud.uid, r = localRow(k, a);
      const state = JSON.stringify({ pack: read(`ef.pack.${k}`, null), quiz: read(`ef.quiz.${k}`, null), xp: r.xp });
      await Promise.all([
        Cloud.set("private/" + uid, { state, rev: rev(k) }, tok, keep),
        Cloud.set("players/" + uid, { name: acc.name, xp: r.xp, packs: r.packs, owned: r.owned, quizzes: r.quizzes, last: Date.now() }, tok, keep),
      ]);
    } catch (e) { dirty = true; console.warn("Sinxronlash xatosi:", e.message); throw e; }
  }
  async function pushNow() { push(); await flush(false); }

  async function pull() {
    const k = id(); if (!online || !k) return;
    const a = accounts(), acc = a[k]; if (!acc || !acc.cloud) return;
    const tok = await token(k), uid = acc.cloud.uid;
    const [pub, priv] = await Promise.all([Cloud.get("players/" + uid, tok), Cloud.get("private/" + uid, tok)]);
    const mine = rev(k);
    if (priv && priv.rev > mine) {
      let st = {};
      try { st = JSON.parse(priv.state || "{}"); } catch {}
      const b = accounts(); // token yangilangan bo'lishi mumkin
      if (st.pack) write(`ef.pack.${k}`, st.pack);
      if (st.quiz) write(`ef.quiz.${k}`, st.quiz);
      b[k].xp = st.xp || 0;
      if (pub && pub.name) b[k].name = pub.name;
      write(AK, b);
      try { localStorage.setItem(revKey(k), String(priv.rev)); } catch {}
    } else if (!priv || priv.rev < mine) { dirty = true; push(); }
  }
  let readyP = null;
  function ready() {
    if (!readyP) readyP = Promise.race([pull().catch((e) => console.warn("Yuklash xatosi:", e.message)), sleep(4000)]);
    return readyP;
  }
  addEventListener("pagehide", () => { flush(true).catch(() => {}); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(true).catch(() => {}); });

  /* ---------- Ro'yxatdan o'tish / kirish ---------- */
  async function signup(name, pw) {
    name = String(name || "").trim();
    if (!NAME_RE.test(name)) return { ok: false, err: "Nom 3-16 belgi: harf, raqam, _ yoki ." };
    if (String(pw || "").length < MIN_PW) return { ok: false, err: `Parol kamida ${MIN_PW} ta belgi bo'lsin` };
    const k = norm(name), a = accounts();
    if (online) {
      try {
        if (await Cloud.get("names/" + k)) return { ok: false, err: "Bu nom band, boshqasini tanlang" };
        const s = await Cloud.signUp(k + "@efootball.app", pw);
        try { await Cloud.create("names", k, { uid: s.uid, name }, s.idToken); }
        catch (e) { try { await Cloud.del(s.idToken); } catch {} return { ok: false, err: cloudErr(e) }; }
        a[k] = { name, created: Date.now(), last: Date.now(), xp: 0, cloud: { uid: s.uid, idToken: s.idToken, refresh: s.refresh, exp: s.exp } };
        write(AK, a); setSession(k);
        await pushNow();
        return { ok: true };
      } catch (e) { return { ok: false, err: cloudErr(e) }; }
    }
    if (a[k]) return { ok: false, err: "Bu nom band, boshqasini tanlang" };
    a[k] = { name, hash: await hashPw(name, pw), created: Date.now(), last: Date.now(), xp: 0 };
    if (!write(AK, a)) return { ok: false, err: "Brauzer ma'lumot saqlashga ruxsat bermadi" };
    setSession(k);
    return { ok: true };
  }
  async function login(name, pw) {
    const k = norm(name), a = accounts();
    if (online) {
      try {
        const s = await Cloud.signIn(k + "@efootball.app", pw);
        const old = a[k] || { name: String(name).trim(), created: Date.now(), xp: 0 };
        a[k] = Object.assign(old, { last: Date.now(), cloud: { uid: s.uid, idToken: s.idToken, refresh: s.refresh, exp: s.exp } });
        write(AK, a); setSession(k);
        await pull();
        return { ok: true };
      } catch (e) { return { ok: false, err: cloudErr(e) }; }
    }
    const acc = a[k];
    if (!acc) return { ok: false, err: "Bunday akkaunt topilmadi" };
    if (acc.hash !== (await hashPw(name, pw))) return { ok: false, err: "Parol noto'g'ri" };
    acc.last = Date.now(); write(AK, a); setSession(k);
    return { ok: true };
  }
  async function changePassword(oldPw, newPw) {
    const k = id(), a = accounts();
    if (!k) return { ok: false, err: "Avval kiring" };
    if (String(newPw || "").length < MIN_PW) return { ok: false, err: `Yangi parol kamida ${MIN_PW} ta belgi bo'lsin` };
    if (newPw === oldPw) return { ok: false, err: "Yangi parol eskisidan farq qilsin" };
    const acc = a[k];
    if (online) {
      try {
        const s = await Cloud.signIn(k + "@efootball.app", oldPw); // eski parolni tekshirish
        const n = await Cloud.changePw(s.idToken, newPw);
        acc.cloud = { uid: n.uid || s.uid, idToken: n.idToken, refresh: n.refresh, exp: n.exp };
        write(AK, a);
        return { ok: true };
      } catch (e) { return { ok: false, err: cloudErr(e) }; }
    }
    if (acc.hash !== (await hashPw(acc.name, oldPw))) return { ok: false, err: "Hozirgi parol noto'g'ri" };
    acc.hash = await hashPw(acc.name, newPw);
    return write(AK, a) ? { ok: true } : { ok: false, err: "Brauzer ma'lumot saqlashga ruxsat bermadi" };
  }
  async function logout() {
    try { await Promise.race([flush(false), sleep(1500)]); } catch {}
    try { localStorage.removeItem(SK); } catch {}
    location.href = "login.html";
  }

  /* ---------- XP ---------- */
  function addXP(n) {
    const k = id(), a = accounts();
    if (!k) return { xp: 0, level: 1, up: false };
    const before = level(a[k].xp || 0);
    a[k].xp = Math.max(0, (a[k].xp || 0) + n); a[k].last = Date.now();
    write(AK, a);
    push();
    const L = level(a[k].xp);
    return { xp: a[k].xp, level: L, up: L > before };
  }
  function touch() { const k = id(), a = accounts(); if (k) { a[k].last = Date.now(); write(AK, a); } }

  /* ---------- Reyting ---------- */
  // field: "xp" | "owned" | "quizzes"
  async function board(field) {
    const k = id(), a = accounts();
    if (!online) {
      const rows = Object.keys(a).map((x) => localRow(x, a));
      return { online: false, rows, mine: rows.find((r) => r.me) || null };
    }
    try { await flush(false); } catch {}
    const list = await Cloud.top("players", field, 100);
    const uid = k && a[k] && a[k].cloud && a[k].cloud.uid;
    const rows = list.map((p) => ({
      id: p.id, name: p.name || "?", xp: p.xp || 0, level: level(p.xp || 0), packs: p.packs || 0,
      owned: p.owned || 0, quizzes: p.quizzes || 0, last: p.last || 0, me: p.id === uid,
    }));
    return { online: true, rows, mine: k ? Object.assign(localRow(k, a), { me: true }) : null };
  }

  /* ---------- Ko'rinish yordamchilari ---------- */
  const PAL = [
    "linear-gradient(135deg,#a855f7,#ec4899)", "linear-gradient(135deg,#22c55e,#06b6d4)", "linear-gradient(135deg,#8b5cf6,#6366f1)",
    "linear-gradient(135deg,#f97316,#ef4444)", "linear-gradient(135deg,#14b8a6,#3b82f6)", "linear-gradient(135deg,#eab308,#f97316)",
  ];
  function avatarBg(name) {
    let h = 0;
    for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) | 0;
    return PAL[Math.abs(h) % PAL.length];
  }
  function ago(ts) {
    if (!ts) return "-";
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 90) return "hozirgina";
    const m = s / 60; if (m < 60) return Math.floor(m) + " daq. oldin";
    const h = m / 60; if (h < 24) return Math.floor(h) + " soat oldin";
    return Math.floor(h / 24) + " kun oldin";
  }
  function avatar(name, cls = "") {
    const i = document.createElement("i");
    i.className = "av " + cls; i.textContent = String(name).charAt(0); i.style.background = avatarBg(name);
    return i;
  }
  /* Parol maydoniga "ko'rsatish / yashirish" tugmasi */
  function eye(input) {
    if (!input || input.dataset.eye) return;
    input.dataset.eye = "1";
    const box = document.createElement("span");
    box.className = "pwbox";
    input.parentNode.insertBefore(box, input);
    box.appendChild(input);
    const b = document.createElement("button");
    b.type = "button"; b.className = "eye"; b.textContent = "Ko'rsat"; b.setAttribute("aria-label", "Parolni ko'rsatish");
    b.onclick = () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      b.textContent = show ? "Yashir" : "Ko'rsat";
    };
    box.appendChild(b);
  }
  function mountUser(sel) {
    const el = document.querySelector(sel), u = user();
    if (!el || !u) return;
    touch();
    const a = document.createElement("a");
    a.className = "chip user"; a.href = "profile.html"; a.title = "Profil";
    const un = document.createElement("span"); un.className = "un"; un.textContent = u.name;
    const lv = document.createElement("em"); lv.className = "lv"; lv.textContent = level(u.xp || 0) + " LVL";
    a.append(avatar(u.name), un, lv);
    const out = document.createElement("button");
    out.type = "button"; out.id = "logoutBtn"; out.className = "chip btn"; out.textContent = "Chiqish";
    out.onclick = logout;
    el.replaceChildren(a, out);
  }

  window.Auth = {
    START_COINS, MIN_PW, online, user, key, signup, login, logout, changePassword, eye, names, addXP, level, progress,
    board, avatar, avatarBg, ago, mountUser, ready, push,
  };
})();