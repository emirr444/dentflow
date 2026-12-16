"use strict";

import { api, esc, toast, formatPhone, minToTime, formatDateTr, clinicSlugFromPath } from "./shared.js";

const slug = clinicSlugFromPath();
let clinicData = null;
let selectedProcId = null;
let selectedSlot = null;

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function loadSlots() {
  const staffId = document.getElementById("dentist-sel").value;
  const date = document.getElementById("date-sel").value;
  const grid = document.getElementById("slot-grid");
  selectedSlot = null;
  if (!staffId || !date || !selectedProcId) {
    grid.innerHTML = `<span class="muted small">Saatleri görmek için işlem, hekim ve tarih seçin.</span>`;
    return;
  }
  const proc = clinicData.procedures.find(p => p.id === selectedProcId);
  const dur = proc ? proc.duration : 30;
  grid.innerHTML = `<span class="muted small">Uygun saatler kontrol ediliyor...</span>`;
  try {
    const res = await api(`/api/public/${encodeURIComponent(slug)}/slots?staffId=${encodeURIComponent(staffId)}&date=${encodeURIComponent(date)}&duration=${dur}`);
    if (!res.slots.length) {
      grid.innerHTML = `<span class="muted small">Seçilen tarihte uygun saat kalmadı.</span>`;
      return;
    }
    grid.innerHTML = res.slots.map(s => `
      <button type="button" class="btn btn-sm slot-btn" data-min="${s.min}">${esc(s.time)}</button>
    `).join("");
  } catch (e) {
    grid.innerHTML = `<span class="badge badge-danger">${esc(e.message)}</span>`;
  }
}

async function init() {
  document.getElementById("staff-login-link").href = `/c/${slug}/giris`;
  try {
    clinicData = await api(`/api/public/${encodeURIComponent(slug)}`);
  } catch (e) {
    document.getElementById("cl-name").textContent = "Klinik Bulunamadı";
    document.getElementById("booking-wrap").classList.add("hidden");
    return;
  }

  document.getElementById("cl-name").textContent = clinicData.name;
  document.getElementById("cl-sub").textContent = clinicData.branding.address || "Online Hasta Randevu Portalı";

  if (!clinicData.onlineBookingEnabled) {
    document.getElementById("booking-wrap").classList.add("hidden");
    document.getElementById("portal-disabled").classList.remove("hidden");
    document.getElementById("cl-phone-fallback").textContent = formatPhone(clinicData.branding.phone);
    return;
  }

  const procList = document.getElementById("proc-list");
  procList.innerHTML = clinicData.procedures.map((p, idx) => `
    <button type="button" class="card card-pad proc-card" data-id="${esc(p.id)}" style="text-align:left;cursor:pointer;padding:12px 14px;${idx === 0 ? "border-color:var(--accent);background:var(--accent-soft)" : ""}">
      <div style="display:flex;justify-content:space-between;gap:8px;font-weight:600">
        <span>${esc(p.name)}</span>
        <span class="muted small">${p.duration} dk</span>
      </div>
      <div class="muted small" style="margin-top:4px">${esc(p.category)}</div>
    </button>
  `).join("");
  if (clinicData.procedures[0]) selectedProcId = clinicData.procedures[0].id;

  procList.addEventListener("click", e => {
    const btn = e.target.closest(".proc-card");
    if (!btn) return;
    selectedProcId = btn.dataset.id;
    procList.querySelectorAll(".proc-card").forEach(el => {
      el.style.borderColor = el === btn ? "var(--accent)" : "var(--border)";
      el.style.background = el === btn ? "var(--accent-soft)" : "var(--surface)";
    });
    loadSlots();
  });

  const denSel = document.getElementById("dentist-sel");
  denSel.innerHTML = clinicData.dentists.map(d => `<option value="${esc(d.id)}">${esc(d.name)} (${esc(d.specialty)})</option>`).join("");
  denSel.addEventListener("change", loadSlots);

  const dateSel = document.getElementById("date-sel");
  dateSel.min = todayStr();
  dateSel.value = todayStr();
  dateSel.addEventListener("change", loadSlots);

  document.getElementById("slot-grid").addEventListener("click", e => {
    const btn = e.target.closest(".slot-btn");
    if (!btn) return;
    selectedSlot = Number(btn.dataset.min);
    document.querySelectorAll(".slot-btn").forEach(b => b.classList.toggle("btn-primary", b === btn));
  });

  loadSlots();
}

document.getElementById("book-form").addEventListener("submit", async e => {
  e.preventDefault();
  const errBox = document.getElementById("book-err");
  errBox.classList.add("hidden");
  if (selectedSlot == null) {
    errBox.textContent = "Lütfen uygun bir randevu saati seçin.";
    errBox.classList.remove("hidden");
    return;
  }
  try {
    const res = await api(`/api/public/${encodeURIComponent(slug)}/book`, {
      method: "POST",
      body: {
        procedureIds: [selectedProcId],
        staffId: document.getElementById("dentist-sel").value,
        date: document.getElementById("date-sel").value,
        startMin: selectedSlot,
        name: document.getElementById("pt-name").value,
        phone: document.getElementById("pt-phone").value,
        coverageType: document.getElementById("pt-coverage").value,
        kvkkNoticeAck: document.getElementById("pt-kvkk").checked ? 1 : 0,
        marketingOptIn: document.getElementById("pt-mkt").checked ? 1 : 0,
        complaint: document.getElementById("pt-complaint").value
      }
    });
    const ap = res.appointment;
    document.getElementById("book-form").classList.add("hidden");
    document.getElementById("book-success").classList.remove("hidden");
    document.getElementById("succ-title").textContent = `${ap.patientName} — Randevu Onaylandı`;
    document.getElementById("succ-meta").textContent = `${formatDateTr(ap.date)} · ${minToTime(ap.startMin)} · ${ap.procedureNames.join(", ")}`;
    document.getElementById("succ-code").textContent = `Kod: #${ap.code}`;
    toast("Randevunuz oluşturuldu!", "ok");
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove("hidden");
  }
});

document.getElementById("new-book-btn").addEventListener("click", () => {
  document.getElementById("book-success").classList.add("hidden");
  document.getElementById("book-form").classList.remove("hidden");
  loadSlots();
});

document.getElementById("toggle-lookup-btn").addEventListener("click", () => {
  document.getElementById("lookup-wrap").classList.toggle("hidden");
});
document.getElementById("close-lookup-btn").addEventListener("click", () => {
  document.getElementById("lookup-wrap").classList.add("hidden");
});

document.getElementById("lookup-form").addEventListener("submit", async e => {
  e.preventDefault();
  const phone = document.getElementById("lkp-phone").value;
  const out = document.getElementById("lkp-results");
  try {
    const res = await api(`/api/public/${encodeURIComponent(slug)}/lookup`, {
      method: "POST",
      body: { phone }
    });
    if (!res.appointments.length) {
      out.innerHTML = `<div class="muted small">Bu numaraya ait aktif randevu bulunamadı.</div>`;
      return;
    }
    out.innerHTML = res.appointments.map(a => `
      <div class="card card-pad" style="margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 14px">
        <div>
          <strong>${formatDateTr(a.date)} · ${minToTime(a.startMin)}</strong>
          <div class="muted small">${esc(a.dentistName)} · ${esc((a.procedureNames || []).join(", "))}</div>
        </div>
        <button type="button" class="btn btn-danger btn-sm cancel-ap-btn" data-id="${esc(a.id)}" data-phone="${esc(phone)}">İptal Et</button>
      </div>
    `).join("");
  } catch (err) {
    out.innerHTML = `<span class="badge badge-danger">${esc(err.message)}</span>`;
  }
});

document.getElementById("lkp-results").addEventListener("click", async e => {
  const btn = e.target.closest(".cancel-ap-btn");
  if (!btn) return;
  try {
    await api(`/api/public/${encodeURIComponent(slug)}/cancel`, {
      method: "POST",
      body: { id: btn.dataset.id, phone: btn.dataset.phone }
    });
    toast("Randevunuz iptal edildi.", "ok");
    btn.closest(".card").remove();
    loadSlots();
  } catch (err) {
    toast(err.message, "err");
  }
});

init();
