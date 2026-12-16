"use strict";

const {
  HttpError, cleanText, clampInt, normalizePhone, isValidTrPhone,
  todayIso, addDays, isIsoDate, dayOfWeek, minToTime, nowMinutes, csvCell
} = require("./util");
const { code, randomId } = require("./crypto");
const { findOrCreatePatient } = require("./store");

const ACTIVE_APPT_STATUSES = new Set(["confirmed", "arrived", "in_chair"]);

function getClinicDentists(db, clinicId) {
  return db.staff.filter(s => s.clinicId === clinicId && s.active !== 0 && s.role === "dentist");
}

function getClinicAllStaff(db, clinicId) {
  return db.staff.filter(s => s.clinicId === clinicId && s.active !== 0);
}

function getDayWindow(clinic, staffMember, dateStr) {
  const dow = dayOfWeek(dateStr);
  const cWin = (clinic.settings && clinic.settings.hours && clinic.settings.hours[dow]) || { on: 0, s: 540, e: 1140 };
  if (!cWin.on) return null;
  if (staffMember && staffMember.hours && staffMember.hours[dow]) {
    const sWin = staffMember.hours[dow];
    if (!sWin.on) return null;
    const s = Math.max(cWin.s, sWin.s);
    const e = Math.min(cWin.e, sWin.e);
    return e > s ? { s, e } : null;
  }
  return cWin;
}

function overlaps(aStart, aDur, bStart, bDur) {
  return aStart < bStart + bDur && bStart < aStart + aDur;
}

function computeSlots(db, clinic, staffId, dateStr, duration) {
  if (!isIsoDate(dateStr)) throw new HttpError(400, "Geçersiz tarih formatı.");
  const today = todayIso();
  if (dateStr < today) return [];
  const maxDate = addDays(today, clinic.settings.maxDays || 30);
  if (dateStr > maxDate) return [];

  const staffMember = db.staff.find(s => s.id === staffId && s.clinicId === clinic.id && s.active !== 0);
  if (!staffMember) throw new HttpError(404, "Hekim bulunamadı.");

  const win = getDayWindow(clinic, staffMember, dateStr);
  if (!win) return [];

  const step = clinic.settings.step || 10;
  const brk = clinic.settings.brk || { on: 0 };
  const lead = clinic.settings.lead || 60;
  const nowM = dateStr === today ? nowMinutes() + lead : -1;
  const unit = staffMember.unit || 1;

  const busy = db.appointments.filter(a =>
    a.clinicId === clinic.id &&
    a.date === dateStr &&
    ACTIVE_APPT_STATUSES.has(a.status) &&
    (a.staffId === staffId || a.unit === unit)
  );
  const blocked = (db.blocks || []).filter(b =>
    b.clinicId === clinic.id &&
    b.date === dateStr &&
    (b.staffId === staffId || b.unit === unit || (!b.staffId && !b.unit))
  );

  const slots = [];
  for (let t = win.s; t + duration <= win.e; t += step) {
    if (t < nowM) continue;
    if (brk.on && overlaps(t, duration, brk.s, brk.e - brk.s)) continue;
    if (busy.some(a => overlaps(t, duration, a.startMin, a.duration))) continue;
    if (blocked.some(b => overlaps(t, duration, b.startMin, b.duration))) continue;
    slots.push({ min: t, time: minToTime(t) });
  }
  return slots;
}

function checkResourceConflict(db, clinicId, { date, startMin, duration, staffId, unit, excludeApptId = null }) {
  const active = db.appointments.filter(a =>
    a.clinicId === clinicId &&
    a.date === date &&
    a.id !== excludeApptId &&
    ACTIVE_APPT_STATUSES.has(a.status)
  );
  const staffClash = active.find(a => a.staffId === staffId && overlaps(startMin, duration, a.startMin, a.duration));
  if (staffClash) {
    return `Hekim çakışması: ${minToTime(staffClash.startMin)} saatinde ${staffClash.patientName} ile randevu var.`;
  }
  const unitClash = active.find(a => (a.unit || 1) === Number(unit) && overlaps(startMin, duration, a.startMin, a.duration));
  if (unitClash) {
    return `Koltuk çakışması: Ünit ${unit} aynı saatte ${unitClash.patientName} için ayrılmış.`;
  }
  return null;
}

function publicClinicPayload(db, clinic) {
  const dentists = getClinicDentists(db, clinic.id).map(s => ({
    id: s.id,
    name: s.name,
    title: s.title,
    specialty: s.specialty,
    color: s.color,
    unit: s.unit
  }));
  const procedures = db.procedures
    .filter(p => p.clinicId === clinic.id && p.active !== 0 && p.onlineVisible !== 0)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .map(p => ({
      id: p.id,
      name: p.name,
      category: p.category,
      duration: p.duration,
      description: p.description
    }));

  return {
    id: clinic.id,
    slug: clinic.slug,
    name: clinic.name,
    branding: clinic.branding,
    onlineBookingEnabled: clinic.settings.onlineBookingEnabled !== 0,
    maxDays: clinic.settings.maxDays || 30,
    dentists,
    procedures
  };
}

function createOnlineBooking(db, clinic, body) {
  if (clinic.settings.onlineBookingEnabled === 0) {
    throw new HttpError(403, "Bu klinik şu an online randevu kabul etmemektedir. Lütfen telefonla ulaşın.");
  }
  const name = cleanText(body.name, 80);
  const phone = normalizePhone(body.phone);
  if (name.length < 2) throw new HttpError(400, "Lütfen adınızı ve soyadınızı girin.");
  if (!isValidTrPhone(phone)) throw new HttpError(400, "Geçerli bir cep telefonu numarası girin (5xx xxx xx xx).");

  const staffId = cleanText(body.staffId, 60);
  const staffMember = db.staff.find(s => s.id === staffId && s.clinicId === clinic.id && s.active !== 0);
  if (!staffMember) throw new HttpError(400, "Lütfen bir hekim seçin.");

  const procIds = Array.isArray(body.procedureIds) ? body.procedureIds.slice(0, 4) : [];
  const procs = procIds
    .map(id => db.procedures.find(p => p.id === id && p.clinicId === clinic.id && p.active !== 0))
    .filter(Boolean);
  if (!procs.length) throw new HttpError(400, "Lütfen en az bir işlem/muayene seçin.");

  const date = cleanText(body.date, 12);
  const startMin = clampInt(body.startMin, 0, 1439, -1);
  const duration = procs.reduce((acc, p) => acc + (p.duration || 30), 0);

  const slots = computeSlots(db, clinic, staffId, date, duration);
  if (!slots.some(s => s.min === startMin)) {
    throw new HttpError(409, "Seçtiğiniz saat artık müsait değil. Lütfen başka bir saat seçin.");
  }

  const patient = findOrCreatePatient(db, clinic.id, name, phone);
  const appt = {
    id: randomId("ap_"),
    clinicId: clinic.id,
    code: code(),
    patientId: patient.id,
    patientName: patient.name,
    patientPhone: patient.phone,
    staffId: staffMember.id,
    unit: staffMember.unit || 1,
    tooth: "",
    procedureIds: procs.map(p => p.id),
    procedureNames: procs.map(p => p.name),
    date,
    startMin,
    duration,
    status: "confirmed",
    source: "online_portal",
    coverageType: ["Bireysel", "Anlaşmalı Kurum", "Özel Sigorta"].includes(body.coverageType) ? body.coverageType : "Bireysel",
    consentStatus: "Alınmadı",
    reminderStatus: "Gönderilmedi",
    kvkkNoticeAck: body.kvkkNoticeAck ? 1 : 0,
    marketingOptIn: body.marketingOptIn ? 1 : 0,
    complaint: cleanText(body.complaint, 300),
    prepNote: "",
    createdAt: new Date().toISOString()
  };
  db.appointments.push(appt);
  return appt;
}

function manageState(db, clinic, user) {
  const today = todayIso();
  const nextWeek = addDays(today, 7);
  const isOwner = user.role === "owner";

  const staff = getClinicAllStaff(db, clinic.id);
  const procedures = db.procedures
    .filter(p => p.clinicId === clinic.id && p.active !== 0)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0));

  const patients = db.patients
    .filter(p => p.clinicId === clinic.id)
    .sort((a, b) => (b.lastVisit || b.createdAt).localeCompare(a.lastVisit || a.createdAt));

  const treatments = db.treatments
    .filter(t => t.clinicId === clinic.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const labOrders = db.labOrders
    .filter(l => l.clinicId === clinic.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const appointments = db.appointments
    .filter(a => a.clinicId === clinic.id)
    .sort((a, b) => (a.date === b.date ? a.startMin - b.startMin : a.date.localeCompare(b.date)));

  const todayAppts = appointments.filter(a => a.date === today && a.status !== "cancelled");
  const upcomingWeekCount = appointments.filter(a => a.date > today && a.date <= nextWeek && ACTIVE_APPT_STATUSES.has(a.status)).length;
  const activeLabCount = labOrders.filter(l => l.status !== "delivered").length;
  const waitlist = (db.waitlist || []).filter(w => w.clinicId === clinic.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const blocks = (db.blocks || []).filter(b => b.clinicId === clinic.id);
  const utsRecords = (db.utsRecords || []).filter(u => u.clinicId === clinic.id).sort((a, b) => b.date.localeCompare(a.date));

  const unitsCount = clinic.settings.unitsCount || 3;
  const bookedTodayMin = todayAppts.reduce((s, a) => s + (Number(a.duration) || 30), 0);
  const totalUnitCapMin = Math.max(1, unitsCount * 540);
  const chairOccupancyPct = Math.min(100, Math.round((bookedTodayMin / totalUnitCapMin) * 100));

  const past30 = addDays(today, -30);
  const recent30 = appointments.filter(a => a.date >= past30 && a.date <= today);
  const noShowCount = recent30.filter(a => a.status === "no_show" || a.status === "cancelled").length;
  const noShowRatePct = recent30.length ? Math.round((noShowCount / recent30.length) * 100) : 0;
  const units = [];
  for (let u = 1; u <= unitsCount; u++) {
    const inChair = todayAppts.find(a => a.unit === u && a.status === "in_chair");
    const waiting = todayAppts.find(a => a.unit === u && a.status === "arrived");
    const nextUp = todayAppts.find(a => a.unit === u && a.status === "confirmed");
    const dentist = staff.find(s => s.unit === u && s.role === "dentist");
    units.push({
      unit: u,
      dentistName: dentist ? dentist.name : `Ünit ${u}`,
      dentistId: dentist ? dentist.id : null,
      status: inChair ? "busy" : waiting ? "waiting" : "available",
      currentAppt: inChair || waiting || null,
      nextAppt: nextUp || null
    });
  }

  return {
    today,
    user: {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      staffId: user.staffId,
      isOwner
    },
    clinic: {
      id: clinic.id,
      slug: clinic.slug,
      name: clinic.name,
      settings: clinic.settings,
      branding: clinic.branding
    },
    metrics: {
      todayCount: todayAppts.length,
      inChairCount: todayAppts.filter(a => a.status === "in_chair").length,
      waitingCount: todayAppts.filter(a => a.status === "arrived").length,
      upcomingWeekCount,
      patientCount: patients.length,
      activeLabCount,
      chairOccupancyPct,
      noShowRatePct,
      waitlistCount: waitlist.length,
      utsCount: utsRecords.length
    },
    units,
    staff,
    procedures,
    patients,
    treatments,
    labOrders,
    appointments,
    waitlist,
    blocks,
    utsRecords
  };
}

function exportCsv(db, clinicId) {
  const rows = [
    ["Tarih", "Saat", "Süre (dk)", "Ünit", "Hekim", "Hasta", "Telefon", "Diş/Bölge", "İşlem", "Hasta Notu", "Durum", "Kaynak"].map(csvCell).join(",")
  ];
  const staffMap = new Map(db.staff.filter(s => s.clinicId === clinicId).map(s => [s.id, s.name]));
  const list = db.appointments
    .filter(a => a.clinicId === clinicId)
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const a of list) {
    rows.push([
      a.date,
      minToTime(a.startMin),
      a.duration || 30,
      `Ünit ${a.unit || 1}`,
      staffMap.get(a.staffId) || "",
      a.patientName,
      a.patientPhone,
      a.tooth || "",
      (a.procedureNames || []).join(" + "),
      a.complaint || "",
      a.status,
      a.source === "online_portal" ? "Online Portal" : "Klinik"
    ].map(csvCell).join(","));
  }
  return "\uFEFF" + rows.join("\r\n");
}

module.exports = {
  ACTIVE_APPT_STATUSES,
  computeSlots,
  checkResourceConflict,
  publicClinicPayload,
  createOnlineBooking,
  manageState,
  exportCsv
};
