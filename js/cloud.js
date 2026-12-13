/* Firebase REST mijozi (kutubxonasiz, fayl sifatida ochsa ham ishlaydi).
   Auth: Email/Parol (nom@efootball.app ko'rinishida). Ma'lumot: Firestore. */
(() => {
  "use strict";
  const C = (window.EF_CONFIG && window.EF_CONFIG.firebase) || {};
  const fbOn = !!(C.apiKey && C.projectId);
  const API = (window.EF_CONFIG && window.EF_CONFIG.apiBase) || "/api/ef";
  const H = {
    auth: C.authHost || "https://identitytoolkit.googleapis.com",
    token: C.tokenHost || "https://securetoken.googleapis.com",
    fs: C.fsHost || "https://firestore.googleapis.com",
  };
  const KEY = encodeURIComponent(C.apiKey || "");
  const DOCS = `${H.fs}/v1/projects/${C.projectId}/databases/(default)/documents`;
  const JSONH = { "Content-Type": "application/json" };
  const bearer = (t) => (t ? { Authorization: "Bearer " + t } : {});

  function cerr(code, message, status) {
    const e = new Error(message || code);
    e.code = code; e.status = status;
    return e;
  }
  async function req(url, opt = {}) {
    let res;
    try { res = await fetch(url, opt); } catch { throw cerr("NETWORK", "Internetga ulanib bo'lmadi"); }
    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok) {
      const er = (data && data.error) || {};
      const msg = er.message || "HTTP " + res.status;
      const code = er.status || String(msg).split(/[\s:]/)[0];
      throw cerr(code, msg, res.status);
    }
    return data;
  }

  /* Firestore qiymatlari */
  const enc = (v) =>
    v === null || v === undefined ? { nullValue: null }
    : typeof v === "boolean" ? { booleanValue: v }
    : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
    : { stringValue: String(v) };
  const dec = (f) =>
    "integerValue" in f ? Number(f.integerValue)
    : "doubleValue" in f ? f.doubleValue
    : "booleanValue" in f ? f.booleanValue
    : "stringValue" in f ? f.stringValue : null;
  const toFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
  function plain(doc) {
    const o = { id: String(doc.name).split("/").pop() };
    for (const [k, v] of Object.entries(doc.fields || {})) o[k] = dec(v);
    return o;
  }

  /* Auth */
  const idt = (path, body) =>
    req(`${H.auth}/v1/accounts:${path}?key=${KEY}`, { method: "POST", headers: JSONH, body: JSON.stringify(body) });
  const session = (r) => ({
    uid: r.localId, idToken: r.idToken, refresh: r.refreshToken,
    exp: Date.now() + (Number(r.expiresIn) || 3600) * 1000 - 60000,
  });
  const signUp = (email, password) => idt("signUp", { email, password, returnSecureToken: true }).then(session);
  const signIn = (email, password) => idt("signInWithPassword", { email, password, returnSecureToken: true }).then(session);
  const changePw = (idToken, password) => idt("update", { idToken, password, returnSecureToken: true }).then(session);
  const del = (idToken) => idt("delete", { idToken });
  async function fresh(s) {
    if (s.exp > Date.now()) return s.idToken;
    const r = await req(`${H.token}/v1/token?key=${KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=refresh_token&refresh_token=" + encodeURIComponent(s.refresh),
    });
    s.idToken = r.id_token; s.refresh = r.refresh_token || s.refresh;
    s.exp = Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60000;
    return s.idToken;
  }

  /* Firestore */
  async function get(path, token) {
    try { return plain(await req(`${DOCS}/${path}?key=${KEY}`, { headers: bearer(token) })); }
    catch (e) { if (e.code === "NOT_FOUND" || e.status === 404) return null; throw e; }
  }
  function set(path, obj, token, keepalive) {
    const mask = Object.keys(obj).map((k) => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
    return req(`${DOCS}/${path}?key=${KEY}&${mask}`, {
      method: "PATCH", headers: { ...JSONH, ...bearer(token) }, body: JSON.stringify({ fields: toFields(obj) }), keepalive: !!keepalive,
    });
  }
  function create(col, docId, obj, token) {
    return req(`${DOCS}/${col}?documentId=${encodeURIComponent(docId)}&key=${KEY}`, {
      method: "POST", headers: { ...JSONH, ...bearer(token) }, body: JSON.stringify({ fields: toFields(obj) }),
    });
  }
  async function top(col, field, limit) {
    const r = await req(`${DOCS}:runQuery?key=${KEY}`, {
      method: "POST", headers: JSONH,
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], orderBy: [{ field: { fieldPath: field }, direction: "DESCENDING" }], limit } }),
    });
    return (r || []).filter((x) => x.document).map((x) => plain(x.document));
  }

  const fb = { signUp, signIn, changePw, del, fresh, get, set, create, top };

  /* ---------- Vercel API (Redis) rejimi: Firebase bilan bir xil interfeys ---------- */
  function apiProbe() {
    if (!/^https?:$/.test(location.protocol)) return false;
    let c = null;
    try { c = JSON.parse(localStorage.getItem("ef.api") || "null"); } catch {}
    const save = (ok) => { try { localStorage.setItem("ef.api", JSON.stringify({ ok, t: Date.now() })); } catch {} };
    if (c && c.ok) { // ishonamiz, orqada tekshiramiz
      fetch(API + "?a=ping", { cache: "no-store" }).then((r) => r.json()).then((j) => save(!!(j && j.ok))).catch(() => {});
      return true;
    }
    if (c && Date.now() - c.t < 60000) return false;
    let ok = false;
    try {
      const x = new XMLHttpRequest();
      x.open("GET", API + "?a=ping", false);
      x.send();
      ok = x.status === 200 && JSON.parse(x.responseText).ok === true;
    } catch {}
    save(ok);
    return ok;
  }
  const mode = fbOn ? "firebase" : apiProbe() ? "api" : "";
  const enabled = !!mode;

  async function call(a, body = {}, keepalive) {
    return req(API, { method: "POST", headers: JSONH, body: JSON.stringify({ a, ...body }), keepalive: !!keepalive });
  }
  const FAR = 3650 * 24 * 3600 * 1000;
  const nameOf = (email) => String(email).split("@")[0];
  const sess = (r) => ({ uid: r.uid, idToken: r.idToken, refresh: "", exp: Date.now() + FAR });
  const docId = (p) => { const [col, id] = String(p).split("/"); return { col, id }; };
  const api = {
    signUp: (email, pw) => call("signup", { name: nameOf(email), pw }).then(sess),
    signIn: (email, pw) => call("login", { name: nameOf(email), pw }).then(sess),
    changePw: (t, pw) => call("changepw", { t, pw }).then(sess),
    del: (t) => call("del", { t }),
    fresh: async (s) => s.idToken,
    async get(path, t) {
      const { col, id } = docId(path);
      if (col === "names") return (await call("getname", { n: id })).doc;
      return (await call("get", { col, id, t })).doc;
    },
    set(path, obj, t, keep) { const { col, id } = docId(path); return call("put", { col, id, data: obj, t }, keep); },
    create(col, id, obj, t) { return call("setname", { name: obj.name, t }); },
    async top(col, field, limit) { return (await call("top", { field, limit })).docs; },
  };

  window.Cloud = Object.assign({ enabled, mode }, mode === "api" ? api : fb);
})();