/* eFootball: umumiy server (Vercel funksiyasi + Redis). Hamma amal bitta manzilda: /api/ef
   Redis ulanishi Vercel'da avtomatik qo'shiladi (UPSTASH_REDIS_REST_URL / KV_REST_API_URL). */
const crypto = require("crypto");

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const NAME_RE = /^[a-z0-9_.]{3,16}$/;
const SESSION_TTL = 60 * 60 * 24 * 60; // 60 kun
const FIELDS = ["xp", "owned", "quizzes"];

async function R(...cmd) {
  const r = await fetch(REDIS_URL, {
    method: "POST",
    headers: { Authorization: "Bearer " + REDIS_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(cmd.map(String)),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
const J = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

class Fail extends Error {
  constructor(status, code, msg) { super(msg || code); this.http = status; this.code = code; }
}
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString("hex");
const int = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));

async function newSession(uid) {
  const t = crypto.randomBytes(24).toString("hex");
  await R("SET", "tok:" + t, uid, "EX", SESSION_TTL);
  return { uid, idToken: t };
}
async function auth(b) {
  const t = String(b.t || "");
  if (!/^[a-f0-9]{48}$/.test(t)) throw new Fail(401, "INVALID_TOKEN", "Sessiya yaroqsiz");
  const uid = await R("GET", "tok:" + t);
  if (!uid) throw new Fail(401, "INVALID_TOKEN", "Sessiya tugagan, qayta kiring");
  R("EXPIRE", "tok:" + t, SESSION_TTL).catch(() => {});
  return uid;
}
async function userOf(uid) {
  const k = await R("GET", "uid:" + uid);
  return k ? { k, u: J(await R("GET", "user:" + k)) } : null;
}
async function index(uid, p) {
  await Promise.all(FIELDS.map((f) => R("ZADD", "z:" + f, p[f] || 0, uid)));
}

const actions = {
  async ping() { await R("PING"); return { ok: true }; },

  async signup(b) {
    const k = String(b.name || "").toLowerCase();
    if (!NAME_RE.test(k)) throw new Fail(400, "INVALID_NAME", "Nom 3-16 belgi: harf, raqam, _ yoki .");
    if (String(b.pw || "").length < 6 || String(b.pw).length > 100) throw new Fail(400, "WEAK_PASSWORD", "Parol kamida 6 ta belgi");
    const uid = crypto.randomBytes(9).toString("hex"), salt = crypto.randomBytes(16).toString("hex");
    const rec = { uid, name: k, salt, hash: hashPw(b.pw, salt), created: Date.now() };
    const ok = await R("SET", "user:" + k, JSON.stringify(rec), "NX");
    if (!ok) throw new Fail(409, "EMAIL_EXISTS", "Bu nom band");
    const pl = { name: k, xp: 0, packs: 0, owned: 0, quizzes: 0, last: Date.now() };
    await R("SET", "uid:" + uid, k);
    await R("SET", "pl:" + uid, JSON.stringify(pl));
    await index(uid, pl);
    return newSession(uid);
  },

  async login(b) {
    const k = String(b.name || "").toLowerCase();
    if (!NAME_RE.test(k)) throw new Fail(400, "INVALID_LOGIN_CREDENTIALS", "Nom yoki parol noto'g'ri");
    const n = await R("INCR", "rl:" + k);
    if (n === 1) await R("EXPIRE", "rl:" + k, 600);
    if (n > 10) throw new Fail(429, "TOO_MANY_ATTEMPTS_TRY_LATER", "Juda ko'p urinish");
    const u = J(await R("GET", "user:" + k));
    const bad = new Fail(400, "INVALID_LOGIN_CREDENTIALS", "Nom yoki parol noto'g'ri");
    if (!u) throw bad;
    const a = Buffer.from(hashPw(b.pw, u.salt)), c = Buffer.from(u.hash);
    if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) throw bad;
    await R("DEL", "rl:" + k);
    return newSession(u.uid);
  },

  async changepw(b) {
    const uid = await auth(b), o = await userOf(uid);
    if (!o || !o.u) throw new Fail(404, "NOT_FOUND", "Akkaunt topilmadi");
    if (String(b.pw || "").length < 6 || String(b.pw).length > 100) throw new Fail(400, "WEAK_PASSWORD", "Parol kamida 6 ta belgi");
    o.u.salt = crypto.randomBytes(16).toString("hex");
    o.u.hash = hashPw(b.pw, o.u.salt);
    await R("SET", "user:" + o.k, JSON.stringify(o.u));
    return newSession(uid); // eski sessiyalar ham amal qiladi, yangisi qaytariladi
  },

  async del(b) {
    const uid = await auth(b), o = await userOf(uid);
    if (o) await R("DEL", "user:" + o.k);
    await Promise.all([R("DEL", "uid:" + uid), R("DEL", "pl:" + uid), R("DEL", "pv:" + uid), ...FIELDS.map((f) => R("ZREM", "z:" + f, uid))]);
    return { ok: true };
  },

  async getname(b) {
    const k = String(b.n || "").toLowerCase();
    if (!NAME_RE.test(k)) return { doc: null };
    const u = J(await R("GET", "user:" + k));
    return { doc: u ? { uid: u.uid, name: u.name } : null };
  },

  async setname(b) {
    const uid = await auth(b), o = await userOf(uid), name = String(b.name || "");
    if (!o || name.toLowerCase() !== o.k) throw new Fail(403, "PERMISSION_DENIED", "Ruxsat yo'q");
    const pl = J(await R("GET", "pl:" + uid)) || {};
    pl.name = name;
    await R("SET", "pl:" + uid, JSON.stringify(pl));
    return { ok: true };
  },

  async get(b) {
    const uid = String(b.id || "");
    if (!/^[a-f0-9]{18}$/.test(uid)) return { doc: null };
    if (b.col === "players") return { doc: J(await R("GET", "pl:" + uid)) };
    if (b.col === "private") {
      if ((await auth(b)) !== uid) throw new Fail(403, "PERMISSION_DENIED", "Ruxsat yo'q");
      return { doc: J(await R("GET", "pv:" + uid)) };
    }
    throw new Fail(400, "BAD_REQUEST", "Noto'g'ri so'rov");
  },

  async put(b) {
    const uid = await auth(b);
    if (String(b.id) !== uid) throw new Fail(403, "PERMISSION_DENIED", "Ruxsat yo'q");
    const d = b.data || {};
    if (b.col === "private") {
      const state = String(d.state || "");
      if (state.length > 80000) throw new Fail(413, "TOO_LARGE", "Ma'lumot juda katta");
      await R("SET", "pv:" + uid, JSON.stringify({ state, rev: Number(d.rev) || 0 }));
      return { ok: true };
    }
    if (b.col === "players") {
      const o = await userOf(uid), prev = J(await R("GET", "pl:" + uid)) || {};
      const pl = {
        name: o && String(d.name || "").toLowerCase() === o.k ? String(d.name) : prev.name || (o && o.k) || "?",
        xp: int(d.xp, 1e8), packs: int(d.packs, 1e6), owned: int(d.owned, 1e4), quizzes: int(d.quizzes, 1e6), last: Date.now(),
      };
      if (pl.xp > (prev.xp || 0) + 50000) throw new Fail(400, "SUSPICIOUS", "XP juda tez oshdi");
      await R("SET", "pl:" + uid, JSON.stringify(pl));
      await index(uid, pl);
      return { ok: true };
    }
    throw new Fail(400, "BAD_REQUEST", "Noto'g'ri so'rov");
  },

  async top(b) {
    const f = FIELDS.includes(b.field) ? b.field : "xp", n = int(b.limit || 100, 100) || 100;
    const ids = (await R("ZREVRANGE", "z:" + f, 0, n - 1)) || [];
    if (!ids.length) return { docs: [] };
    const rows = await R("MGET", ...ids.map((i) => "pl:" + i));
    return { docs: rows.map((r, i) => { const p = J(r); return p ? Object.assign(p, { id: ids[i] }) : null; }).filter(Boolean) };
  },
};

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return J(req.body) || {};
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return J(Buffer.concat(chunks).toString("utf8")) || {};
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const send = (code, obj) => { res.statusCode = code; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(obj)); };
  try {
    if (!REDIS_URL || !REDIS_TOKEN) return send(200, { ok: false, why: "Redis ulanmagan" });
    const url = new URL(req.url, "http://x");
    const b = req.method === "POST" ? await readBody(req) : {};
    const a = req.method === "POST" ? b.a : url.searchParams.get("a");
    if (a !== "ping" && req.method !== "POST") throw new Fail(405, "BAD_REQUEST", "POST kerak");
    if (!actions[a]) throw new Fail(400, "BAD_REQUEST", "Noma'lum amal");
    send(200, await actions[a](b));
  } catch (e) {
    if (e instanceof Fail) return send(e.http, { error: { status: e.code, message: e.message } });
    console.error(e);
    if (req.method === "GET") return send(200, { ok: false });
    send(500, { error: { status: "INTERNAL", message: "Server xatosi" } });
  }
};