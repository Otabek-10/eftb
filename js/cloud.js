/* Firebase REST mijozi (kutubxonasiz, fayl sifatida ochsa ham ishlaydi).
   Auth: Email/Parol (nom@efootball.app ko'rinishida). Ma'lumot: Firestore. */
(() => {
  "use strict";
  const C = (window.EF_CONFIG && window.EF_CONFIG.firebase) || {};
  const enabled = !!(C.apiKey && C.projectId);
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

  window.Cloud = { enabled, signUp, signIn, changePw, del, fresh, get, set, create, top };
})();