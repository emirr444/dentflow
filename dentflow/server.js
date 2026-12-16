"use strict";

const http = require("http");
const path = require("path");
const { loadConfig } = require("./lib/config");
const {
  loadDb, saveDb, findClinicBySlug, uniqueSlug, defaults, defaultBranding, findOrCreatePatient
} = require("./lib/store");
const {
  requireRate, getSession, createSession, clearSession, requireCsrf, requireAuth, attemptLogin
} = require("./lib/auth");
const {
  computeSlots, checkResourceConflict, publicClinicPayload, createOnlineBooking, manageState, exportCsv
} = require("./lib/domain");
const {
  sendJson, sendText, redirect, clientIp, readJson, serveFile, SECURITY_HEADERS
} = require("./lib/http");
const { hashPassword, randomId, tempPassword, code } = require("./lib/crypto");
const {
  HttpError, cleanText, cleanMultiline, clampInt, slugify, normalizePhone, isValidTrPhone, todayIso
} = require("./lib/util");

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const cfg = loadConfig();
let db = loadDb(cfg);

function save() {
  db = saveDb(db);
}

function starterProcedures(clinicId) {
  return [
    { id: randomId("pr_"), clinicId, name: "İlk Muayene & Panoramik Röntgen", category: "Muayene", duration: 30, price: 1200, onlineVisible: 1, description: "Detaylı ağız içi muayene ve tedavi planlaması.", active: 1, sort: 1 },
    { id: randomId("pr_"), clinicId, name: "Diş Taşı Temizliği (Detertraj)", category: "Periodontoloji", duration: 30, price: 2400, onlineVisible: 1, description: "Ultrasonik diş taşı temizliği ve polisaj.", active: 1, sort: 2 },
    { id: randomId("pr_"), clinicId, name: "Kompozit Estetik Dolgu", category: "Konservatif", duration: 45, price: 3200, onlineVisible: 1, description: "Tek diş çürük temizliği ve estetik dolgu.", active: 1, sort: 3 },
    { id: randomId("pr_"), clinicId, name: "Kanal Tedavisi (Endodonti)", category: "Endodonti", duration: 60, price: 6500, onlineVisible: 1, description: "Endodontik kanal tedavisi.", active: 1, sort: 4 },
    { id: randomId("pr_"), clinicId, name: "Zirkonyum Kuron Kaplama", category: "Protez", duration: 45, price: 11500, onlineVisible: 0, description: "Dijital ölçülü zirkonyum kaplama.", active: 1, sort: 5 },
    { id: randomId("pr_"), clinicId, name: "Titanyum Dental İmplant", category: "İmplantoloji", duration: 60, price: 24000, onlineVisible: 0, description: "Cerrahi implant uygulaması.", active: 1, sort: 6 }
  ];
}

async function handleApi(req, res, url) {
  const p = url.pathname;
  const method = req.method.toUpperCase();
  const ip = clientIp(req, cfg);
  const lim = cfg.limits || {};

  // Platform overview
  if (method === "GET" && p === "/api/platform") {
    const clinics = db.clinics
      .filter(c => c.status === "active")
      .map(c => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        tagline: c.branding.tagline,
        accent: c.branding.accent,
        unitsCount: c.settings.unitsCount || 3,
        dentistCount: db.staff.filter(s => s.clinicId === c.id && s.role === "dentist" && s.active !== 0).length
      }));
    return sendJson(res, 200, { platformName: cfg.platformName, clinics });
  }

  // Register new clinic
  if (method === "POST" && p === "/api/auth/register") {
    requireCsrf(req);
    requireRate(`reg:${ip}`, lim.signupsPerDay || 5, 86400000, "Günlük klinik kayıt limitine ulaşıldı.");
    const body = await readJson(req);
    const clinicName = cleanText(body.clinicName, 80);
    const ownerName = cleanText(body.ownerName, 80);
    const username = cleanText(body.username, 32).toLowerCase().replace(/[^a-z0-9._-]/g, "");
    const password = String(body.password || "");
    const phone = normalizePhone(body.phone);
    const unitsCount = clampInt(body.unitsCount, 1, 12, 3);

    if (clinicName.length < 3) throw new HttpError(400, "Klinik adı en az 3 karakter olmalıdır.");
    if (ownerName.length < 2) throw new HttpError(400, "Hekim / Yönetici adı gereklidir.");
    if (username.length < 3) throw new HttpError(400, "Kullanıcı adı en az 3 karakter (harf, rakam, nokta) olmalıdır.");
    if (password.length < 6) throw new HttpError(400, "Şifre en az 6 karakter olmalıdır.");
    if (phone && !isValidTrPhone(phone)) throw new HttpError(400, "Geçerli bir cep telefonu girin (5xx...).");

    const slug = uniqueSlug(db, slugify(clinicName));
    const clinicId = randomId("c_");
    const staffId = randomId("st_");
    const userId = randomId("u_");
    const sDef = defaults();
    sDef.unitsCount = unitsCount;

    const clinic = {
      id: clinicId,
      slug,
      name: clinicName,
      status: "active",
      createdAt: new Date().toISOString(),
      settings: sDef,
      branding: {
        ...defaultBranding(),
        phone,
        loginTitle: `${clinicName} Yönetim Sistemi`,
        loginSubtitle: "Hekim, asistan ve hasta takip paneli."
      }
    };
    const staffMember = {
      id: staffId,
      clinicId,
      name: ownerName,
      title: "Başhekim · Klinik Sahibi",
      specialty: "Genel Diş Hekimliği",
      role: "dentist",
      unit: 1,
      phone,
      color: "#0284c7",
      active: 1,
      hours: sDef.hours,
      createdAt: new Date().toISOString()
    };
    const user = {
      id: userId,
      clinicId,
      username,
      password: hashPassword(password),
      role: "owner",
      staffId,
      name: ownerName,
      mustChangePassword: false,
      createdAt: new Date().toISOString()
    };

    db.clinics.push(clinic);
    db.staff.push(staffMember);
    db.users.push(user);
    db.procedures.push(...starterProcedures(clinicId));
    save();

    createSession(res, user, cfg);
    return sendJson(res, 201, { ok: true, slug, redirect: `/c/${slug}/panel` });
  }

  // Login
  if (method === "POST" && p === "/api/auth/login") {
    requireCsrf(req);
    const body = await readJson(req);
    const slug = cleanText(body.slug, 48);
    const clinic = findClinicBySlug(db, slug);
    if (!clinic) throw new HttpError(404, "Klinik bulunamadı.");
    const user = attemptLogin(req, db, clinic.id, body.username, body.password, cfg);
    createSession(res, user, cfg);
    return sendJson(res, 200, { ok: true, redirect: `/c/${clinic.slug}/panel` });
  }

  if (method === "POST" && p === "/api/auth/logout") {
    requireCsrf(req);
    clearSession(req, res, cfg);
    return sendJson(res, 200, { ok: true });
  }

  if (method === "GET" && p === "/api/auth/me") {
    const s = getSession(req);
    if (!s) return sendJson(res, 200, { authenticated: false });
    const user = db.users.find(u => u.id === s.userId);
    const clinic = user ? db.clinics.find(c => c.id === user.clinicId) : null;
    if (!user || !clinic) return sendJson(res, 200, { authenticated: false });
    return sendJson(res, 200, {
      authenticated: true,
      user: { id: user.id, username: user.username, name: user.name, role: user.role },
      clinic: { id: clinic.id, slug: clinic.slug, name: clinic.name }
    });
  }

  // Public Secondary Patient Portal APIs
  let m = /^\/api\/public\/([^/]+)$/.exec(p);
  if (method === "GET" && m) {
    const clinic = findClinicBySlug(db, m[1]);
    if (!clinic || clinic.status !== "active") throw new HttpError(404, "Klinik bulunamadı.");
    return sendJson(res, 200, publicClinicPayload(db, clinic));
  }

  m = /^\/api\/public\/([^/]+)\/slots$/.exec(p);
  if (method === "GET" && m) {
    const clinic = findClinicBySlug(db, m[1]);
    if (!clinic || clinic.status !== "active") throw new HttpError(404, "Klinik bulunamadı.");
    const staffId = cleanText(url.searchParams.get("staffId"), 60);
    const date = cleanText(url.searchParams.get("date"), 12);
    const duration = clampInt(url.searchParams.get("duration"), 15, 240, 30);
    return sendJson(res, 200, { slots: computeSlots(db, clinic, staffId, date, duration) });
  }

  m = /^\/api\/public\/([^/]+)\/book$/.exec(p);
  if (method === "POST" && m) {
    requireCsrf(req);
    requireRate(`book:${ip}`, lim.bookingPerIp || 10, lim.bookingWindowMs || 600000, "Çok fazla randevu denemesi.");
    const clinic = findClinicBySlug(db, m[1]);
    if (!clinic || clinic.status !== "active") throw new HttpError(404, "Klinik bulunamadı.");
    const body = await readJson(req);
    const appt = createOnlineBooking(db, clinic, body);
    save();
    return sendJson(res, 201, { ok: true, appointment: appt });
  }

  m = /^\/api\/public\/([^/]+)\/lookup$/.exec(p);
  if (method === "POST" && m) {
    requireCsrf(req);
    requireRate(`lkp:${ip}`, lim.lookupsPerHour || 40, 3600000, "Sorgulama limiti aşıldı.");
    const clinic = findClinicBySlug(db, m[1]);
    if (!clinic) throw new HttpError(404, "Klinik bulunamadı.");
    const body = await readJson(req);
    const phone = normalizePhone(body.phone);
    if (!isValidTrPhone(phone)) throw new HttpError(400, "Geçerli bir telefon numarası girin.");
    const staffMap = new Map(db.staff.filter(s => s.clinicId === clinic.id).map(s => [s.id, s.name]));
    const list = db.appointments
      .filter(a => a.clinicId === clinic.id && normalizePhone(a.patientPhone) === phone && a.date >= todayIso() && a.status !== "cancelled")
      .map(a => ({ ...a, dentistName: staffMap.get(a.staffId) || "Hekim" }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
    return sendJson(res, 200, { appointments: list });
  }

  m = /^\/api\/public\/([^/]+)\/cancel$/.exec(p);
  if (method === "POST" && m) {
    requireCsrf(req);
    const clinic = findClinicBySlug(db, m[1]);
    if (!clinic) throw new HttpError(404, "Klinik bulunamadı.");
    const body = await readJson(req);
    const apptId = cleanText(body.id, 60);
    const phone = normalizePhone(body.phone);
    const appt = db.appointments.find(a => a.id === apptId && a.clinicId === clinic.id && normalizePhone(a.patientPhone) === phone);
    if (!appt) throw new HttpError(404, "Randevu bulunamadı.");
    appt.status = "cancelled";
    save();
    return sendJson(res, 200, { ok: true });
  }

  // Authenticated Clinic Panel APIs
  if (p.startsWith("/api/manage")) {
    const { user, clinic } = requireAuth(req, db);
    if (method !== "GET") requireCsrf(req);

    if (method === "GET" && p === "/api/manage/state") {
      return sendJson(res, 200, manageState(db, clinic, user));
    }

    if (method === "GET" && p === "/api/manage/slots") {
      const staffId = cleanText(url.searchParams.get("staffId"), 60);
      const date = cleanText(url.searchParams.get("date"), 12);
      const duration = clampInt(url.searchParams.get("duration"), 15, 240, 30);
      return sendJson(res, 200, { slots: computeSlots(db, clinic, staffId, date, duration) });
    }

    if (method === "GET" && p === "/api/manage/export.csv") {
      const csv = exportCsv(db, clinic.id);
      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${clinic.slug}-randevular.csv"`,
        "Cache-Control": "no-store",
        ...SECURITY_HEADERS
      });
      return res.end(csv);
    }

    // Patients
    if (method === "POST" && p === "/api/manage/patients") {
      const body = await readJson(req);
      const name = cleanText(body.name, 80);
      const phone = normalizePhone(body.phone);
      if (name.length < 2) throw new HttpError(400, "Hasta adı gereklidir.");
      if (!isValidTrPhone(phone)) throw new HttpError(400, "Geçerli bir telefon numarası girin (5xx...).");
      const exists = db.patients.find(pt => pt.clinicId === clinic.id && normalizePhone(pt.phone) === phone);
      if (exists) throw new HttpError(409, "Bu telefon numarası ile kayıtlı hasta zaten var.");

      const allergies = Array.isArray(body.allergies)
        ? body.allergies.map(x => cleanText(x, 40)).filter(Boolean)
        : String(body.allergies || "").split(",").map(x => cleanText(x, 40)).filter(Boolean);
      const systemicConditions = Array.isArray(body.systemicConditions)
        ? body.systemicConditions.map(x => cleanText(x, 40)).filter(Boolean)
        : String(body.systemicConditions || "").split(",").map(x => cleanText(x, 40)).filter(Boolean);

      const pt = {
        id: randomId("pt_"),
        clinicId: clinic.id,
        name,
        phone,
        birthYear: body.birthYear ? clampInt(body.birthYear, 1920, 2026, null) : null,
        bloodType: cleanText(body.bloodType, 10),
        allergies,
        systemicConditions,
        notes: cleanMultiline(body.notes, 800),
        odontogram: {},
        clinicalNotes: [],
        visitCount: 0,
        createdAt: new Date().toISOString(),
        lastVisit: null
      };
      db.patients.push(pt);
      save();
      return sendJson(res, 201, { ok: true, patient: pt });
    }

    let pm = /^\/api\/manage\/patients\/([^/]+)$/.exec(p);
    if (method === "PATCH" && pm) {
      const pt = db.patients.find(x => x.id === pm[1] && x.clinicId === clinic.id);
      if (!pt) throw new HttpError(404, "Hasta bulunamadı.");
      const body = await readJson(req);
      if (body.name != null) pt.name = cleanText(body.name, 80) || pt.name;
      if (body.birthYear !== undefined) pt.birthYear = body.birthYear ? clampInt(body.birthYear, 1920, 2026, null) : null;
      if (body.bloodType != null) pt.bloodType = cleanText(body.bloodType, 10);
      if (body.allergies !== undefined) {
        pt.allergies = Array.isArray(body.allergies)
          ? body.allergies.map(x => cleanText(x, 40)).filter(Boolean)
          : String(body.allergies || "").split(",").map(x => cleanText(x, 40)).filter(Boolean);
      }
      if (body.systemicConditions !== undefined) {
        pt.systemicConditions = Array.isArray(body.systemicConditions)
          ? body.systemicConditions.map(x => cleanText(x, 40)).filter(Boolean)
          : String(body.systemicConditions || "").split(",").map(x => cleanText(x, 40)).filter(Boolean);
      }
      if (body.notes !== undefined) pt.notes = cleanMultiline(body.notes, 800);
      save();
      return sendJson(res, 200, { ok: true, patient: pt });
    }

    pm = /^\/api\/manage\/patients\/([^/]+)\/tooth$/.exec(p);
    if (method === "PUT" && pm) {
      const pt = db.patients.find(x => x.id === pm[1] && x.clinicId === clinic.id);
      if (!pt) throw new HttpError(404, "Hasta bulunamadı.");
      const body = await readJson(req);
      const tooth = cleanText(body.tooth, 4);
      if (!/^[1-4][1-8]$/.test(tooth)) throw new HttpError(400, "Geçersiz FDI diş numarası.");
      const valid = new Set(["healthy", "caries", "filling", "root_canal", "crown", "implant", "missing", "bridge"]);
      const status = valid.has(body.status) ? body.status : "healthy";
      pt.odontogram = pt.odontogram || {};
      if (status === "healthy" && !body.note) {
        delete pt.odontogram[tooth];
      } else {
        pt.odontogram[tooth] = { status, note: cleanText(body.note, 200) };
      }
      save();
      return sendJson(res, 200, { ok: true, odontogram: pt.odontogram });
    }

    pm = /^\/api\/manage\/patients\/([^/]+)\/notes$/.exec(p);
    if (method === "POST" && pm) {
      const pt = db.patients.find(x => x.id === pm[1] && x.clinicId === clinic.id);
      if (!pt) throw new HttpError(404, "Hasta bulunamadı.");
      const body = await readJson(req);
      const text = cleanMultiline(body.text, 1000);
      if (!text) throw new HttpError(400, "Klinik not boş olamaz.");
      pt.clinicalNotes = pt.clinicalNotes || [];
      pt.clinicalNotes.unshift({
        id: randomId("cn_"),
        date: todayIso(),
        author: user.name,
        text
      });
      save();
      return sendJson(res, 201, { ok: true, clinicalNotes: pt.clinicalNotes });
    }

    // Treatments
    if (method === "POST" && p === "/api/manage/treatments") {
      const body = await readJson(req);
      const pt = db.patients.find(x => x.id === body.patientId && x.clinicId === clinic.id);
      if (!pt) throw new HttpError(404, "Hasta bulunamadı.");
      const proc = db.procedures.find(x => x.id === body.procedureId && x.clinicId === clinic.id);
      const tr = {
        id: randomId("tr_"),
        clinicId: clinic.id,
        patientId: pt.id,
        tooth: cleanText(body.tooth, 16) || "Genel",
        procedureId: proc ? proc.id : null,
        procedureName: cleanText(body.procedureName, 80) || (proc ? proc.name : "Tedavi"),
        dentistId: cleanText(body.dentistId, 60) || user.staffId || "",
        status: ["planned", "in_progress", "completed", "cancelled"].includes(body.status) ? body.status : "planned",
        price: clampInt(body.price != null ? body.price : (proc ? proc.price : 0), 0, 500000, 0),
        note: cleanText(body.note, 250),
        plannedDate: cleanText(body.plannedDate, 12) || todayIso(),
        completedDate: body.status === "completed" ? todayIso() : null,
        createdAt: new Date().toISOString()
      };
      db.treatments.push(tr);
      save();
      return sendJson(res, 201, { ok: true, treatment: tr });
    }

    pm = /^\/api\/manage\/treatments\/([^/]+)$/.exec(p);
    if (method === "PATCH" && pm) {
      const tr = db.treatments.find(x => x.id === pm[1] && x.clinicId === clinic.id);
      if (!tr) throw new HttpError(404, "Tedavi kaydı bulunamadı.");
      const body = await readJson(req);
      if (["planned", "in_progress", "completed", "cancelled"].includes(body.status)) {
        tr.status = body.status;
        tr.completedDate = body.status === "completed" ? todayIso() : null;
      }
      if (body.price != null) tr.price = clampInt(body.price, 0, 500000, tr.price);
      if (body.note != null) tr.note = cleanText(body.note, 250);
      save();
      return sendJson(res, 200, { ok: true, treatment: tr });
    }

    if (method === "DELETE" && pm) {
      const idx = db.treatments.findIndex(x => x.id === pm[1] && x.clinicId === clinic.id);
      if (idx < 0) throw new HttpError(404, "Tedavi kaydı bulunamadı.");
      db.treatments.splice(idx, 1);
      save();
      return sendJson(res, 200, { ok: true });
    }

    // Lab Orders
    if (method === "POST" && p === "/api/manage/lab") {
      const body = await readJson(req);
      const pt = db.patients.find(x => x.id === body.patientId && x.clinicId === clinic.id);
      if (!pt) throw new HttpError(404, "Hasta bulunamadı.");
      const workType = cleanText(body.workType, 80);
      if (!workType) throw new HttpError(400, "Protez/iş türü gereklidir.");
      const order = {
        id: randomId("lab_"),
        clinicId: clinic.id,
        patientId: pt.id,
        dentistId: cleanText(body.dentistId, 60) || user.staffId || "",
        tooth: cleanText(body.tooth, 24) || "-",
        workType,
        labName: cleanText(body.labName, 60) || "Merkez Dental Lab",
        shade: cleanText(body.shade, 16) || "A2",
        status: "sent",
        sentDate: todayIso(),
        dueDate: cleanText(body.dueDate, 12) || todayIso(),
        cost: clampInt(body.cost, 0, 200000, 0),
        note: cleanText(body.note, 240),
        createdAt: new Date().toISOString()
      };
      db.labOrders.push(order);
      save();
      return sendJson(res, 201, { ok: true, order });
    }

    pm = /^\/api\/manage\/lab\/([^/]+)$/.exec(p);
    if (method === "PATCH" && pm) {
      const order = db.labOrders.find(x => x.id === pm[1] && x.clinicId === clinic.id);
      if (!order) throw new HttpError(404, "Laboratuvar kaydı bulunamadı.");
      const body = await readJson(req);
      if (["sent", "trial", "ready", "delivered"].includes(body.status)) order.status = body.status;
      if (body.note != null) order.note = cleanText(body.note, 240);
      save();
      return sendJson(res, 200, { ok: true, order });
    }

    // Appointments
    if (method === "POST" && p === "/api/manage/appointments") {
      const body = await readJson(req);
      let pt = null;
      if (body.newPatientName && body.newPatientPhone) {
        const phone = normalizePhone(body.newPatientPhone);
        if (!isValidTrPhone(phone)) throw new HttpError(400, "Geçerli bir telefon numarası girin (5xx...).");
        pt = findOrCreatePatient(db, clinic.id, cleanText(body.newPatientName, 80), phone);
      } else {
        const patientId = cleanText(body.patientId, 60);
        pt = db.patients.find(x => x.id === patientId && x.clinicId === clinic.id);
      }
      if (!pt) throw new HttpError(404, "Hasta seçilmelidir.");
      const staffMember = db.staff.find(s => s.id === body.staffId && s.clinicId === clinic.id);
      if (!staffMember) throw new HttpError(404, "Hekim seçilmelidir.");

      const reqProcIds = Array.isArray(body.procedureIds)
        ? body.procedureIds
        : (body.procedureId ? [body.procedureId] : []);
      const procs = reqProcIds
        .map(id => db.procedures.find(pr => pr.id === id && pr.clinicId === clinic.id))
        .filter(Boolean);

      const defaultDur = procs.reduce((s, pr) => s + (pr.duration || 30), 0) || 30;
      const duration = clampInt(body.duration || defaultDur, 10, 240, defaultDur);
      const startMin = clampInt(body.startMin, 0, 1439, 540);
      const date = cleanText(body.date, 12) || todayIso();
      const unit = clampInt(body.unit || staffMember.unit || 1, 1, 12, 1);

      const conflict = checkResourceConflict(db, clinic.id, { date, startMin, duration, staffId: staffMember.id, unit });
      if (conflict && !body.force) {
        throw new HttpError(409, conflict);
      }

      const appt = {
        id: randomId("ap_"),
        clinicId: clinic.id,
        code: code(),
        patientId: pt.id,
        patientName: pt.name,
        patientPhone: pt.phone,
        staffId: staffMember.id,
        unit,
        tooth: cleanText(body.tooth, 24),
        procedureIds: procs.map(pr => pr.id),
        procedureNames: procs.length ? procs.map(pr => pr.name) : [cleanText(body.procedureName, 80) || "Muayene"],
        date,
        startMin,
        duration,
        actualDuration: null,
        status: "confirmed",
        source: "clinic",
        coverageType: ["Bireysel", "Anlaşmalı Kurum", "Özel Sigorta"].includes(body.coverageType) ? body.coverageType : "Bireysel",
        consentStatus: ["Alınmadı", "SMS/e-Nabız Onaylı", "Islak İmzalı"].includes(body.consentStatus) ? body.consentStatus : "Alınmadı",
        reminderStatus: ["Gönderilmedi", "SMS Gönderildi", "WhatsApp Gönderildi", "Hasta Onayladı"].includes(body.reminderStatus) ? body.reminderStatus : "Gönderilmedi",
        complaint: cleanText(body.complaint, 300),
        prepNote: cleanText(body.prepNote, 300),
        createdAt: new Date().toISOString()
      };
      db.appointments.push(appt);
      save();
      return sendJson(res, 201, { ok: true, appointment: appt });
    }

    pm = /^\/api\/manage\/appointments\/([^/]+)$/.exec(p);
    if (method === "PATCH" && pm) {
      const appt = db.appointments.find(x => x.id === pm[1] && x.clinicId === clinic.id);
      if (!appt) throw new HttpError(404, "Randevu bulunamadı.");
      const body = await readJson(req);
      const valid = new Set(["confirmed", "arrived", "in_chair", "completed", "cancelled", "no_show"]);
      if (valid.has(body.status)) {
        appt.status = body.status;
        if (body.status === "completed") {
          const pt = db.patients.find(x => x.id === appt.patientId);
          if (pt) {
            pt.visitCount = (pt.visitCount || 0) + 1;
            pt.lastVisit = appt.date;
          }
        }
      }
      if (body.unit != null) appt.unit = clampInt(body.unit, 1, 12, appt.unit);
      if (body.staffId) {
        const st = db.staff.find(s => s.id === body.staffId && s.clinicId === clinic.id);
        if (st) appt.staffId = st.id;
      }
      if (body.date) appt.date = cleanText(body.date, 12);
      if (body.startMin != null) appt.startMin = clampInt(body.startMin, 0, 1439, appt.startMin);
      if (body.duration != null) appt.duration = clampInt(body.duration, 10, 240, appt.duration);
      if (body.actualDuration != null) appt.actualDuration = clampInt(body.actualDuration, 5, 300, appt.duration);
      if (body.tooth !== undefined) appt.tooth = cleanText(body.tooth, 24);
      if (body.coverageType && ["Bireysel", "Anlaşmalı Kurum", "Özel Sigorta"].includes(body.coverageType)) appt.coverageType = body.coverageType;
      if (body.consentStatus && ["Alınmadı", "SMS/e-Nabız Onaylı", "Islak İmzalı"].includes(body.consentStatus)) appt.consentStatus = body.consentStatus;
      if (body.reminderStatus && ["Gönderilmedi", "SMS Gönderildi", "WhatsApp Gönderildi", "Hasta Onayladı"].includes(body.reminderStatus)) appt.reminderStatus = body.reminderStatus;
      if (body.complaint !== undefined) appt.complaint = cleanText(body.complaint, 300);
      if (body.prepNote !== undefined) appt.prepNote = cleanText(body.prepNote, 300);
      if (Array.isArray(body.procedureIds)) {
        const procs = body.procedureIds
          .map(id => db.procedures.find(pr => pr.id === id && pr.clinicId === clinic.id))
          .filter(Boolean);
        if (procs.length) {
          appt.procedureIds = procs.map(pr => pr.id);
          appt.procedureNames = procs.map(pr => pr.name);
        }
      }
      if (["confirmed", "arrived", "in_chair"].includes(appt.status) && !body.force) {
        const conflict = checkResourceConflict(db, clinic.id, {
          date: appt.date, startMin: appt.startMin, duration: appt.duration,
          staffId: appt.staffId, unit: appt.unit, excludeApptId: appt.id
        });
        if (conflict) throw new HttpError(409, conflict);
      }
      save();
      return sendJson(res, 200, { ok: true, appointment: appt });
    }

    if (method === "POST" && p === "/api/manage/checkin") {
      const body = await readJson(req);
      const q = cleanText(body.query, 40).toLowerCase();
      const norm = normalizePhone(q);
      const today = todayIso();
      const appt = db.appointments.find(a =>
        a.clinicId === clinic.id &&
        a.date === today &&
        (a.status === "confirmed" || a.status === "arrived") &&
        ((norm && normalizePhone(a.patientPhone) === norm) || a.patientName.toLowerCase().includes(q) || a.code === q)
      );
      if (!appt) throw new HttpError(404, "Bugün için eşleşen aktif randevu bulunamadı.");
      appt.status = appt.status === "confirmed" ? "arrived" : "in_chair";
      save();
      return sendJson(res, 200, { ok: true, appointment: appt });
    }

    // Procedures
    if (method === "POST" && p === "/api/manage/procedures") {
      if (user.role !== "owner") throw new HttpError(403, "Yetkiniz yok.");
      const body = await readJson(req);
      const name = cleanText(body.name, 80);
      if (!name) throw new HttpError(400, "İşlem adı gereklidir.");
      const proc = {
        id: randomId("pr_"),
        clinicId: clinic.id,
        name,
        category: cleanText(body.category, 32) || "Muayene",
        duration: clampInt(body.duration, 15, 240, 30),
        price: clampInt(body.price, 0, 500000, 0),
        onlineVisible: body.onlineVisible ? 1 : 0,
        description: cleanText(body.description, 240),
        active: 1,
        sort: db.procedures.filter(x => x.clinicId === clinic.id).length + 1
      };
      db.procedures.push(proc);
      save();
      return sendJson(res, 201, { ok: true, procedure: proc });
    }

    pm = /^\/api\/manage\/procedures\/([^/]+)$/.exec(p);
    if (method === "PATCH" && pm) {
      if (user.role !== "owner") throw new HttpError(403, "Yetkiniz yok.");
      const proc = db.procedures.find(x => x.id === pm[1] && x.clinicId === clinic.id);
      if (!proc) throw new HttpError(404, "İşlem bulunamadı.");
      const body = await readJson(req);
      if (body.name != null) proc.name = cleanText(body.name, 80) || proc.name;
      if (body.category != null) proc.category = cleanText(body.category, 32);
      if (body.duration != null) proc.duration = clampInt(body.duration, 15, 240, proc.duration);
      if (body.price != null) proc.price = clampInt(body.price, 0, 500000, proc.price);
      if (body.onlineVisible !== undefined) proc.onlineVisible = body.onlineVisible ? 1 : 0;
      save();
      return sendJson(res, 200, { ok: true, procedure: proc });
    }

    if (method === "DELETE" && pm) {
      if (user.role !== "owner") throw new HttpError(403, "Yetkiniz yok.");
      const proc = db.procedures.find(x => x.id === pm[1] && x.clinicId === clinic.id);
      if (!proc) throw new HttpError(404, "İşlem bulunamadı.");
      proc.active = 0;
      save();
      return sendJson(res, 200, { ok: true });
    }

    // Staff
    if (method === "POST" && p === "/api/manage/staff") {
      if (user.role !== "owner") throw new HttpError(403, "Yetkiniz yok.");
      const body = await readJson(req);
      const name = cleanText(body.name, 80);
      if (!name) throw new HttpError(400, "Ad soyad gereklidir.");
      const role = body.role === "assistant" ? "assistant" : "dentist";
      const username = cleanText(body.username || slugify(name).replace(/-/g, "."), 32).toLowerCase();
      if (db.users.some(u => u.clinicId === clinic.id && u.username.toLowerCase() === username)) {
        throw new HttpError(409, "Bu kullanıcı adı klinikte zaten kullanılıyor.");
      }
      const pwd = tempPassword();
      const staffMember = {
        id: randomId("st_"),
        clinicId: clinic.id,
        name,
        title: cleanText(body.title, 80) || (role === "dentist" ? "Diş Hekimi" : "Klinik Asistanı"),
        specialty: cleanText(body.specialty, 40) || "Genel Diş Hekimliği",
        role,
        unit: role === "dentist" ? clampInt(body.unit, 1, 12, 1) : 0,
        phone: normalizePhone(body.phone),
        color: cleanText(body.color, 16) || "#0284c7",
        active: 1,
        hours: clinic.settings.hours,
        createdAt: new Date().toISOString()
      };
      const newUser = {
        id: randomId("u_"),
        clinicId: clinic.id,
        username,
        password: hashPassword(pwd),
        role,
        staffId: staffMember.id,
        name,
        mustChangePassword: true,
        createdAt: new Date().toISOString()
      };
      db.staff.push(staffMember);
      db.users.push(newUser);
      save();
      return sendJson(res, 201, { ok: true, staff: staffMember, credentials: { username, password: pwd } });
    }

    // Waitlist
    if (method === "POST" && p === "/api/manage/waitlist") {
      const body = await readJson(req);
      const pt = db.patients.find(x => x.id === body.patientId && x.clinicId === clinic.id);
      if (!pt) throw new HttpError(404, "Hasta seçilmelidir.");
      const item = {
        id: randomId("wl_"),
        clinicId: clinic.id,
        patientId: pt.id,
        patientName: pt.name,
        patientPhone: pt.phone,
        staffId: cleanText(body.staffId, 60),
        procedureName: cleanText(body.procedureName, 80) || "Muayene",
        preferredNote: cleanText(body.preferredNote, 200),
        createdAt: new Date().toISOString()
      };
      db.waitlist = db.waitlist || [];
      db.waitlist.push(item);
      save();
      return sendJson(res, 201, { ok: true, item });
    }

    pm = /^\/api\/manage\/waitlist\/([^/]+)$/.exec(p);
    if (method === "DELETE" && pm) {
      db.waitlist = (db.waitlist || []).filter(w => !(w.id === pm[1] && w.clinicId === clinic.id));
      save();
      return sendJson(res, 200, { ok: true });
    }

    // Calendar Blocks (Acil / Yeni Hasta / Kapalı)
    if (method === "POST" && p === "/api/manage/blocks") {
      const body = await readJson(req);
      const blk = {
        id: randomId("blk_"),
        clinicId: clinic.id,
        date: cleanText(body.date, 12) || todayIso(),
        startMin: clampInt(body.startMin, 0, 1439, 540),
        duration: clampInt(body.duration, 10, 240, 30),
        unit: body.unit ? clampInt(body.unit, 1, 12, 1) : null,
        staffId: cleanText(body.staffId, 60) || null,
        type: ["acil", "yeni_hasta", "kapali"].includes(body.type) ? body.type : "acil",
        title: cleanText(body.title, 60) || "Acil / Yeni Hasta Bloğu",
        createdAt: new Date().toISOString()
      };
      db.blocks = db.blocks || [];
      db.blocks.push(blk);
      save();
      return sendJson(res, 201, { ok: true, block: blk });
    }

    pm = /^\/api\/manage\/blocks\/([^/]+)$/.exec(p);
    if (method === "DELETE" && pm) {
      db.blocks = (db.blocks || []).filter(b => !(b.id === pm[1] && b.clinicId === clinic.id));
      save();
      return sendJson(res, 200, { ok: true });
    }

    // UTS Traceability
    if (method === "POST" && p === "/api/manage/uts") {
      const body = await readJson(req);
      const pt = db.patients.find(x => x.id === body.patientId && x.clinicId === clinic.id);
      if (!pt) throw new HttpError(404, "Hasta seçilmelidir.");
      const udi = cleanText(body.udi, 100);
      const brand = cleanText(body.brand, 80);
      if (!udi || !brand) throw new HttpError(400, "Marka/Ürün ve ÜTS Barkod/Lot numarası gereklidir.");
      const rec = {
        id: randomId("uts_"),
        clinicId: clinic.id,
        patientId: pt.id,
        dentistId: cleanText(body.dentistId, 60) || user.staffId || "",
        tooth: cleanText(body.tooth, 16) || "-",
        brand,
        udi,
        date: cleanText(body.date, 12) || todayIso(),
        note: cleanText(body.note, 200)
      };
      db.utsRecords = db.utsRecords || [];
      db.utsRecords.push(rec);
      save();
      return sendJson(res, 201, { ok: true, record: rec });
    }

    // Settings
    if (method === "PUT" && p === "/api/manage/settings") {
      if (user.role !== "owner") throw new HttpError(403, "Yetkiniz yok.");
      const body = await readJson(req);
      if (body.name) clinic.name = cleanText(body.name, 80);
      if (body.tagline != null) clinic.branding.tagline = cleanText(body.tagline, 140);
      if (body.address != null) clinic.branding.address = cleanText(body.address, 180);
      if (body.phone != null) clinic.branding.phone = normalizePhone(body.phone);
      if (body.unitsCount != null) clinic.settings.unitsCount = clampInt(body.unitsCount, 1, 12, 3);
      if (body.clinicType && ["muayenehane", "poliklinik", "adsm"].includes(body.clinicType)) clinic.settings.clinicType = body.clinicType;
      if (body.step != null) clinic.settings.step = clampInt(body.step, 10, 60, 10);
      if (body.onlineBookingEnabled !== undefined) clinic.settings.onlineBookingEnabled = body.onlineBookingEnabled ? 1 : 0;
      if (body.showPrices !== undefined) clinic.branding.showPrices = body.showPrices ? 1 : 0;
      save();
      return sendJson(res, 200, { ok: true, clinic });
    }
  }

  throw new HttpError(404, "API uç noktası bulunamadı.");
}

function handlePage(req, res, url) {
  const p = url.pathname;
  if (p === "/") return serveFile(res, path.join(PUBLIC_DIR, "index.html"));
  if (p === "/kayit") return serveFile(res, path.join(PUBLIC_DIR, "register.html"));

  let m = /^\/c\/([^/]+)\/?$/.exec(p);
  if (m) return redirect(res, `/c/${m[1]}/giris`);

  m = /^\/c\/([^/]+)\/giris\/?$/.exec(p);
  if (m) return serveFile(res, path.join(PUBLIC_DIR, "login.html"));

  m = /^\/c\/([^/]+)\/panel\/?$/.exec(p);
  if (m) return serveFile(res, path.join(PUBLIC_DIR, "panel.html"));

  m = /^\/c\/([^/]+)\/randevu\/?$/.exec(p);
  if (m) return serveFile(res, path.join(PUBLIC_DIR, "randevu.html"));

  if (p.startsWith("/assets/")) {
    const rel = path.normalize(p).replace(/^(\.\.(\/|\\|$))+/, "");
    const target = path.join(PUBLIC_DIR, rel);
    if (target.startsWith(PUBLIC_DIR) && serveFile(res, target)) return;
  }

  return sendText(res, 404, "Sayfa bulunamadı.");
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else {
      handlePage(req, res, url);
    }
  } catch (err) {
    if (err instanceof HttpError) {
      return sendJson(res, err.status, { error: err.message, details: err.details || undefined });
    }
    console.error("[server error]", err);
    return sendJson(res, 500, { error: "Sunucu hatası oluştu." });
  }
});

server.listen(cfg.port, () => {
  console.log(`DentaFlow Clinic OS running at http://localhost:${cfg.port}`);
});
