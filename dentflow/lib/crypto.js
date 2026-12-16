"use strict";

const crypto = require("crypto");

const N = 16384, R = 8, P = 1, KEYLEN = 64;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, KEYLEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 }).toString("hex");
  return { algo: "scrypt", N, r: R, p: P, salt, hash };
}

function verifyPassword(password, record) {
  if (!record || !record.salt || !record.hash) return false;
  try {
    const out = crypto.scryptSync(String(password), record.salt, KEYLEN, {
      N: record.N || N, r: record.r || R, p: record.p || P, maxmem: 64 * 1024 * 1024
    });
    const expected = Buffer.from(record.hash, "hex");
    return out.length === expected.length && crypto.timingSafeEqual(out, expected);
  } catch {
    return false;
  }
}

const token = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");
const code = () => String(crypto.randomInt(100000, 1000000));
const tempPassword = () => `Denta${crypto.randomInt(1000, 9999)}`;
const randomId = (prefix = "") => prefix + crypto.randomBytes(7).toString("hex");
const sha256 = value => crypto.createHash("sha256").update(String(value)).digest("hex");
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

module.exports = { hashPassword, verifyPassword, token, code, tempPassword, randomId, sha256, safeEqual };
