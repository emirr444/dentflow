"use strict";

const { verifyPassword, token, sha256, safeEqual } = require("./crypto");
const { parseCookies, serializeCookie, clientIp } = require("./http");
const { HttpError } = require("./util");

const COOKIE_NAME = "df_session";
const sessions = new Map();
const loginAttempts = new Map();
const rateBuckets = new Map();

function hitRate(key, limit, windowMs) {
  const now = Date.now();
  let list = rateBuckets.get(key) || [];
  list = list.filter(ts => now - ts < windowMs);
  if (list.length >= limit) {
    rateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

function requireRate(key, limit, windowMs, msg = "Çok fazla istek. Lütfen biraz bekleyin.") {
  if (!hitRate(key, limit, windowMs)) {
    throw new HttpError(429, msg);
  }
}

function getSession(req) {
  const cookies = parseCookies(req);
  const raw = cookies[COOKIE_NAME];
  if (!raw) return null;
  const s = sessions.get(sha256(raw));
  if (!s) return null;
  if (Date.now() > s.expiresAt) {
    sessions.delete(sha256(raw));
    return null;
  }
  return s;
}

function createSession(res, user, cfg) {
  const raw = token(32);
  const days = cfg && cfg.sessionDays ? cfg.sessionDays : 7;
  const maxAge = days * 86400;
  sessions.set(sha256(raw), {
    userId: user.id,
    clinicId: user.clinicId,
    role: user.role,
    staffId: user.staffId || null,
    expiresAt: Date.now() + maxAge * 1000
  });
  res.setHeader("Set-Cookie", serializeCookie(COOKIE_NAME, raw, {
    maxAge,
    httpOnly: true,
    sameSite: "Lax",
    secure: !!(cfg && cfg.secureCookies)
  }));
}

function clearSession(req, res, cfg) {
  const cookies = parseCookies(req);
  const raw = cookies[COOKIE_NAME];
  if (raw) sessions.delete(sha256(raw));
  res.setHeader("Set-Cookie", serializeCookie(COOKIE_NAME, "", {
    maxAge: 0,
    httpOnly: true,
    sameSite: "Lax",
    secure: !!(cfg && cfg.secureCookies)
  }));
}

function requireCsrf(req) {
  const h = req.headers["x-requested-with"];
  if (!h || !safeEqual(h, "dentaflow")) {
    throw new HttpError(403, "Güvenlik doğrulaması başarısız (CSRF).");
  }
}

function requireAuth(req, db) {
  const s = getSession(req);
  if (!s) throw new HttpError(401, "Oturum açmanız gerekiyor.");
  const user = db.users.find(u => u.id === s.userId);
  if (!user) throw new HttpError(401, "Geçersiz oturum.");
  const clinic = db.clinics.find(c => c.id === user.clinicId);
  if (!clinic || clinic.status === "suspended") throw new HttpError(403, "Klinik hesabı aktif değil.");
  return { session: s, user, clinic };
}

function attemptLogin(req, db, clinicId, username, password, cfg) {
  const ip = clientIp(req, cfg);
  const key = `${ip}:${clinicId}:${String(username || "").toLowerCase()}`;
  const now = Date.now();
  const lim = (cfg && cfg.limits) || {};
  const winMs = lim.loginWindowMs || 900000;
  const lockMs = lim.loginLockMs || 300000;
  const maxAtt = lim.loginAttempts || 5;

  let rec = loginAttempts.get(key) || { fails: [], lockedUntil: 0 };
  if (rec.lockedUntil && now < rec.lockedUntil) {
    const mins = Math.ceil((rec.lockedUntil - now) / 60000);
    throw new HttpError(429, `Çok fazla hatalı giriş. ${mins} dakika sonra tekrar deneyin.`);
  }
  rec.fails = rec.fails.filter(ts => now - ts < winMs);

  const uname = String(username || "").trim().toLowerCase();
  const user = db.users.find(u => u.clinicId === clinicId && u.username.toLowerCase() === uname);
  if (!user || !verifyPassword(password, user.password)) {
    rec.fails.push(now);
    if (rec.fails.length >= maxAtt) {
      rec.lockedUntil = now + lockMs;
      rec.fails = [];
    }
    loginAttempts.set(key, rec);
    throw new HttpError(401, "Kullanıcı adı veya şifre hatalı.");
  }

  loginAttempts.delete(key);
  return user;
}

module.exports = {
  requireRate, getSession, createSession, clearSession,
  requireCsrf, requireAuth, attemptLogin
};
