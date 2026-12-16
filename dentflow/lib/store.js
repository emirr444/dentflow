"use strict";

const fs = require("fs");
const path = require("path");
const { seedPlatform } = require("./seed");
const { clampInt, cleanText, normalizePhone } = require("./util");

const ROOT = path.join(__dirname, "..");
const DATA_DIR = process.env.DENTAFLOW_DATA_DIR ? path.resolve(process.env.DENTAFLOW_DATA_DIR) : path.join(ROOT, "data");
const DB_PATH = path.join(DATA_DIR, "dentaflow.json");
const BAK_PATH = path.join(DATA_DIR, "dentaflow.json.bak");
const TMP_PATH = path.join(DATA_DIR, "dentaflow.json.tmp");
const SQLITE_PATH = path.join(DATA_DIR, "dentaflow.sqlite");

let DatabaseSync = null;
try { ({ DatabaseSync } = require("node:sqlite")); } catch {}
let sqlDb = null;

function defaults() {
  const hours = {};
  for (let d = 0; d < 7; d++) {
    hours[d] = { on: d === 0 ? 0 : 1, s: 540, e: d === 6 ? 1020 : 1140 };
  }
  return {
    clinicType: "poliklinik",
    hours,
    brk: { on: 1, s: 750, e: 810 },
    step: 10,
    maxDays: 30,
    lead: 60,
    autoConfirm: 1,
    unitsCount: 3,
    onlineBookingEnabled: 1,
    currency: "TRY"
  };
}

function defaultBranding() {
  return {
    accent: "#0284c7",
    tagline: "Klinik yönetim ve hasta takip sistemi.",
    description: "",
    address: "",
    phone: "",
    email: "",
    loginTitle: "Klinik Yönetim Paneline Giriş",
    loginSubtitle: "Hasta kartları, odontogram, tedavi planları ve koltuk takvimi.",
    showPrices: 1
  };
}

function normalizeClinic(c) {
  c.id = cleanText(c.id, 60) || `c_${Math.random().toString(36).slice(2, 12)}`;
  c.slug = cleanText(c.slug, 48);
  c.name = cleanText(c.name, 80) || "Diş Kliniği";
  c.status = c.status === "suspended" ? "suspended" : "active";
  c.createdAt = c.createdAt || new Date().toISOString();
  const d = defaults();
  c.settings = Object.assign({}, d, c.settings || {});
  c.settings.clinicType = ["muayenehane", "poliklinik", "adsm"].includes(c.settings.clinicType) ? c.settings.clinicType : "poliklinik";
  c.settings.hours = Object.assign({}, d.hours, c.settings.hours || {});
  c.settings.brk = Object.assign({}, d.brk, c.settings.brk || {});
  c.settings.step = clampInt(c.settings.step, 10, 60, 10);
  c.settings.maxDays = clampInt(c.settings.maxDays, 1, 90, 30);
  c.settings.lead = clampInt(c.settings.lead, 0, 1440, 60);
  c.settings.unitsCount = clampInt(c.settings.unitsCount, 1, 12, 3);
  c.settings.onlineBookingEnabled = c.settings.onlineBookingEnabled === 0 ? 0 : 1;
  c.branding = Object.assign({}, defaultBranding(), c.branding || {});
  return c;
}

function normalizeDb(db) {
  const out = db && typeof db === "object" ? db : {};
  out.version = 1;
  out.clinics = Array.isArray(out.clinics) ? out.clinics.map(normalizeClinic) : [];
  out.users = Array.isArray(out.users) ? out.users : [];
  out.staff = Array.isArray(out.staff) ? out.staff : [];
  out.procedures = Array.isArray(out.procedures) ? out.procedures : [];
  out.patients = Array.isArray(out.patients) ? out.patients : [];
  out.treatments = Array.isArray(out.treatments) ? out.treatments : [];
  out.payments = Array.isArray(out.payments) ? out.payments : [];
  out.labOrders = Array.isArray(out.labOrders) ? out.labOrders : [];
  out.appointments = Array.isArray(out.appointments) ? out.appointments : [];
  out.waitlist = Array.isArray(out.waitlist) ? out.waitlist : [];
  out.blocks = Array.isArray(out.blocks) ? out.blocks : [];
  out.utsRecords = Array.isArray(out.utsRecords) ? out.utsRecords : [];
  return out;
}

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function getSql() {
  if (sqlDb) return sqlDb;
  if (!DatabaseSync) return null;
  ensureDirs();
  sqlDb = new DatabaseSync(SQLITE_PATH);
  sqlDb.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS kv_store (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  return sqlDb;
}

function readFromSqlite() {
  const s = getSql();
  if (!s) return null;
  const row = s.prepare("SELECT value FROM kv_store WHERE key = 'dentaflow_db'").get();
  if (!row || !row.value) return null;
  return JSON.parse(row.value);
}

function writeToSqlite(db) {
  const s = getSql();
  if (!s) return;
  const json = JSON.stringify(db);
  s.prepare(`
    INSERT INTO kv_store (key, value, updated_at)
    VALUES ('dentaflow_db', ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(json, new Date().toISOString());
}

function writeJsonSafe(db) {
  ensureDirs();
  const payload = JSON.stringify(db, null, 2);
  fs.writeFileSync(TMP_PATH, payload, "utf8");
  if (fs.existsSync(DB_PATH)) {
    try { fs.copyFileSync(DB_PATH, BAK_PATH); } catch {}
  }
  fs.renameSync(TMP_PATH, DB_PATH);
}

function loadDb(cfg) {
  ensureDirs();
  let raw = null;
  try { raw = readFromSqlite(); } catch {}
  if (!raw && fs.existsSync(DB_PATH)) {
    try { raw = JSON.parse(fs.readFileSync(DB_PATH, "utf8")); } catch {}
  }
  if (!raw && fs.existsSync(BAK_PATH)) {
    try { raw = JSON.parse(fs.readFileSync(BAK_PATH, "utf8")); } catch {}
  }
  if (!raw) {
    raw = cfg && cfg.seedDemo ? seedPlatform() : { version: 1 };
    const normalized = normalizeDb(raw);
    saveDb(normalized);
    return normalized;
  }
  const normalized = normalizeDb(raw);
  try { writeToSqlite(normalized); } catch {}
  return normalized;
}

function saveDb(db) {
  const normalized = normalizeDb(db);
  try { writeToSqlite(normalized); } catch {}
  writeJsonSafe(normalized);
  return normalized;
}

function findClinicBySlug(db, slug) {
  const s = cleanText(slug, 48).toLowerCase();
  return db.clinics.find(c => c.slug.toLowerCase() === s) || null;
}

function findClinicById(db, id) {
  return db.clinics.find(c => c.id === id) || null;
}

function uniqueSlug(db, base) {
  let slug = base || "klinik";
  if (!findClinicBySlug(db, slug)) return slug;
  for (let i = 2; i < 500; i++) {
    const candidate = `${slug}-${i}`;
    if (!findClinicBySlug(db, candidate)) return candidate;
  }
  return `${slug}-${Date.now().toString(36)}`;
}

function findOrCreatePatient(db, clinicId, name, phone, extra = {}) {
  const norm = normalizePhone(phone);
  let p = db.patients.find(x => x.clinicId === clinicId && normalizePhone(x.phone) === norm);
  if (!p) {
    p = {
      id: `pt_${Math.random().toString(36).slice(2, 10)}`,
      clinicId,
      name: cleanText(name, 80) || "Hasta",
      phone: norm,
      birthYear: extra.birthYear ? clampInt(extra.birthYear, 1920, 2026, null) : null,
      bloodType: cleanText(extra.bloodType, 10) || "",
      allergies: Array.isArray(extra.allergies) ? extra.allergies : [],
      systemicConditions: Array.isArray(extra.systemicConditions) ? extra.systemicConditions : [],
      notes: cleanText(extra.notes, 600) || "",
      odontogram: {},
      clinicalNotes: [],
      visitCount: 0,
      createdAt: new Date().toISOString(),
      lastVisit: null
    };
    db.patients.push(p);
  } else if (name && p.name === "Hasta") {
    p.name = cleanText(name, 80);
  }
  return p;
}

module.exports = {
  DATA_DIR, defaults, defaultBranding, loadDb, saveDb,
  findClinicBySlug, findClinicById, uniqueSlug, findOrCreatePatient
};
