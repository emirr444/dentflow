"use strict";

import {
  api, esc, toast, formatPhone, minToTime, formatDateTr,
  openModal, closeModal, clinicSlugFromPath
} from "./shared.js";
import { renderOdontogram, TOOTH_STATUSES } from "./panel/odontogram.js";

const slug = clinicSlugFromPath();
let state = null;
let currentTab = "takvim";
let selectedPatientId = null;
let selectedTooth = null;
let patientSearch = "";
let calDate = null;
let calView = "unit"; // "unit" | "day" | "week"
let calFilterStaff = "all";

// Theme management
function initTheme() {
  const saved = localStorage.getItem("dentflow-theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  document.documentElement.setAttribute("data-theme", theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme");
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("dentflow-theme", next);
}

const TAB_TITLES = {
  takvim: "Takvim & Randevu Planlama",
  kokpit: "Klinik Akış & Ünitler",
  hastalar: "Hasta Kartları & FDI Odontogram",
  lab: "Laboratuvar & Protez Takibi",
  tedaviler: "Hizmet & İşlem Kataloğu",
  ekip: "Hekim & Asistan Ekibi",
  ayarlar: "Klinik Ayarları"
};

const APPT_STATUS = {
  confirmed: { label: "Planlandı", cls: "badge-info" },
  arrived: { label: "Beklemede", cls: "badge-warn" },
  in_chair: { label: "Koltukta", cls: "badge-teal" },
  completed: { label: "Tamamlandı", cls: "badge-ok" },
  cancelled: { label: "İptal", cls: "badge-neutral" },
  no_show: { label: "Gelmedi", cls: "badge-danger" }
};

const LAB_STATUS = {
  sent: { label: "Ölçü Gönderildi", cls: "badge-warn", next: "trial", nextLabel: "Provası Geldi" },
  trial: { label: "Prova Aşaması", cls: "badge-purple", next: "ready", nextLabel: "Klinikte Hazır" },
  ready: { label: "Klinikte Hazır", cls: "badge-info", next: "delivered", nextLabel: "Hastaya Takıldı" },
  delivered: { label: "Hastaya Takıldı", cls: "badge-ok", next: null }
};

function addDaysIso(iso, delta) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function weekDaysFrom(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const dow = dt.getDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const mon = addDaysIso(iso, mondayOffset);
  return Array.from({ length: 7 }, (_, i) => addDaysIso(mon, i));
}

async function loadState() {
  try {
    state = await api("/api/manage/state");
  } catch {
    window.location.href = `/c/${slug}/giris`;
    return false;
  }
  if (!calDate) calDate = state.today;
  if (!selectedPatientId && state.patients.length) selectedPatientId = state.patients[0].id;

  initTheme();

  document.getElementById("sb-clinic-name").textContent = state.clinic.name;
  document.getElementById("sb-user-name").textContent = state.user.name;
  const av = document.getElementById("sb-avatar");
  if (av) {
    const parts = String(state.user.name || "DT").replace(/^(Uzm\.\s*|Dt\.\s*)/i, "").trim().split(/\s+/);
    av.textContent = ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "DT";
  }
  document.getElementById("role-badge").textContent = state.user.isOwner
    ? "Başhekim / Sahip"
    : (state.user.role === "assistant" ? "Klinik Asistanı" : "Diş Hekimi");
  document.getElementById("cnt-patients").textContent = state.patients.length;
  document.getElementById("cnt-today").textContent = state.metrics.todayCount;
  document.getElementById("cnt-lab").textContent = state.metrics.activeLabCount;
  document.getElementById("sb-portal-link").href = `/c/${state.clinic.slug}/randevu`;

  // Add theme toggle to panel topbar
  const topbarRight = document.querySelector(".panel-topbar > div:last-child");
  if (topbarRight && !document.getElementById("theme-toggle")) {
    const toggle = document.createElement("button");
    toggle.id = "theme-toggle";
    toggle.className = "theme-toggle";
    toggle.setAttribute("aria-label", "Tema değiştir");
    toggle.innerHTML = `
      <svg class="moon-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
      </svg>
      <svg class="sun-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
      </svg>
    `;
    toggle.addEventListener("click", toggleTheme);
    topbarRight.prepend(toggle);
  }

  if (!state.user.isOwner) {
    document.querySelectorAll('[data-tab="ayarlar"]').forEach(el => el.classList.add("hidden"));
  }
  return true;
}

function setTab(tab) {
  currentTab = TAB_TITLES[tab] ? tab : "takvim";
  window.location.hash = currentTab;
  document.getElementById("page-title").textContent = TAB_TITLES[currentTab];
  document.querySelectorAll("[data-tab]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === currentTab);
  });
  render();
}

function staffName(id) {
  const s = state.staff.find(x => x.id === id);
  return s ? s.name : "-";
}

function patientName(id) {
  const p = state.patients.find(x => x.id === id);
  return p ? p.name : "-";
}

// ==========================================
// 1. TAKVIM & RANDEVU PLANLAMA (TIME GRID)
// ==========================================
function renderTakvim() {
  const dentists = state.staff.filter(s => s.role === "dentist");
  const startHour = 9;
  const endHour = 19;
  const totalSlots = (endHour - startHour) * 2; // 30-min slots
  const pxPerMin = 44 / 30;

  let columns = [];
  if (calView === "unit") {
    const unitsCount = state.clinic.settings.unitsCount || 3;
    for (let u = 1; u <= unitsCount; u++) {
      const d = dentists.find(x => x.unit === u);
      columns.push({
        key: `u_${u}`,
        date: calDate,
        staffId: d ? d.id : (dentists[0] ? dentists[0].id : ""),
        unit: u,
        title: `Ünit ${u}`,
        sub: d ? d.name : "Ortak Koltuk"
      });
    }
  } else if (calView === "day") {
    const visibleDocs = calFilterStaff === "all" ? dentists : dentists.filter(d => d.id === calFilterStaff);
    columns = visibleDocs.map(d => ({
      key: d.id,
      date: calDate,
      staffId: d.id,
      unit: d.unit || 1,
      title: d.name,
      sub: `Ünit ${d.unit || 1} · ${d.specialty}`
    }));
  } else {
    const dayNames = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
    columns = weekDaysFrom(calDate).map(dt => {
      const [y, m, d] = dt.split("-").map(Number);
      const dow = new Date(y, m - 1, d).getDay();
      return {
        key: dt,
        date: dt,
        staffId: calFilterStaff !== "all" ? calFilterStaff : (dentists[0] ? dentists[0].id : ""),
        unit: 1,
        title: `${dayNames[dow]} ${d}/${m}`,
        sub: dt === state.today ? "Bugün" : ""
      };
    });
  }

  const colTemplate = `68px repeat(${Math.max(1, columns.length)}, minmax(150px, 1fr))`;

  const timeCells = Array.from({ length: totalSlots }, (_, idx) => {
    const min = startHour * 60 + idx * 30;
    const isHour = idx % 2 === 0;
    return `<div class="cal-time-cell">${isHour ? minToTime(min) : ""}</div>`;
  }).join("");

  const colHtml = columns.map(col => {
    const slotsHtml = Array.from({ length: totalSlots }, (_, idx) => {
      const min = startHour * 60 + idx * 30;
      const isHourEnd = idx % 2 === 1;
      return `<div class="cal-slot ${isHourEnd ? "hour-start" : ""}" data-date="${esc(col.date)}" data-min="${min}" data-staff="${esc(col.staffId)}" data-unit="${col.unit}" title="Planlamak için tıklayın (${minToTime(min)})"></div>`;
    }).join("");

    const appts = state.appointments.filter(a => {
      if (a.date !== col.date) return false;
      if (calView === "unit") return (a.unit || 1) === col.unit && (calFilterStaff === "all" || a.staffId === calFilterStaff);
      if (calView === "day") return a.staffId === col.staffId;
      return calFilterStaff === "all" || a.staffId === calFilterStaff;
    });

    const colBlocks = (state.blocks || []).filter(b => {
      if (b.date !== col.date) return false;
      if (calView === "unit") return !b.unit || b.unit === col.unit;
      if (calView === "day") return !b.staffId || b.staffId === col.staffId;
      return true;
    });

    const blocksHtml = colBlocks.map(b => {
      const top = Math.max(0, (b.startMin - startHour * 60) * pxPerMin);
      const height = Math.max(24, (b.duration || 30) * pxPerMin - 2);
      return `
        <div class="cal-block" style="top:${top}px;height:${height}px">
          <span>${minToTime(b.startMin)} ${esc(b.title)}</span>
          <button type="button" class="del-block-btn" data-id="${esc(b.id)}" title="Bloğu Kaldır" style="border:none;background:transparent;cursor:pointer;font-weight:700;color:#64748b">×</button>
        </div>
      `;
    }).join("");

    const eventsHtml = appts.map(a => {
      const top = Math.max(0, (a.startMin - startHour * 60) * pxPerMin);
      const height = Math.max(26, (a.duration || 30) * pxPerMin - 2);
      const procText = (a.procedureNames || []).join(", ");
      const noteText = a.complaint || a.prepNote || "";
      const riskWarn = (a.duration >= 60 && a.reminderStatus !== "Hasta Onayladı" && a.status === "confirmed") ? " · Onay Bekliyor" : "";
      return `
        <div class="cal-event st-${esc(a.status)}" data-appt-id="${esc(a.id)}" style="top:${top}px;height:${height}px" title="${esc(a.patientName)} — ${esc(procText)}">
          <div class="cal-event-top">
            <span>${minToTime(a.startMin)} ${esc(a.patientName)}</span>
            ${a.tooth ? `<span class="mono" style="font-size:10px">#${esc(a.tooth)}</span>` : ""}
          </div>
          <div class="cal-event-sub">${esc(procText)}${noteText ? ` · ${esc(noteText)}` : ""}${riskWarn}</div>
        </div>
      `;
    }).join("");

    return `<div class="cal-col">${slotsHtml}${blocksHtml}${eventsHtml}</div>`;
  }).join("");

  return `
    <div class="card">
      <div class="cal-toolbar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" id="cal-prev">←</button>
          <button type="button" class="btn btn-sm" id="cal-today">Bugün</button>
          <button type="button" class="btn btn-sm" id="cal-next">→</button>
          <input type="date" class="input" id="cal-date" value="${esc(calDate)}" style="width:150px;min-height:34px">
          <select class="select" id="cal-staff" style="width:190px;min-height:34px">
            <option value="all">Tüm Hekimler</option>
            ${dentists.map(d => `<option value="${esc(d.id)}" ${calFilterStaff === d.id ? "selected" : ""}>${esc(d.name)}</option>`).join("")}
          </select>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <div style="display:inline-flex;border:1px solid var(--border-strong);border-radius:8px;overflow:hidden">
            <button type="button" class="btn btn-sm ${calView === "unit" ? "btn-primary" : "btn-ghost"}" id="view-unit-btn" style="border:none;border-radius:0">Ünit Bazlı</button>
            <button type="button" class="btn btn-sm ${calView === "day" ? "btn-primary" : "btn-ghost"}" id="view-day-btn" style="border:none;border-radius:0">Hekim Bazlı</button>
            <button type="button" class="btn btn-sm ${calView === "week" ? "btn-primary" : "btn-ghost"}" id="view-week-btn" style="border:none;border-radius:0">Haftalık</button>
          </div>
          <button type="button" class="btn btn-sm" id="add-block-btn">+ Blok Ekle</button>
          <a href="/api/manage/export.csv" class="btn btn-sm">CSV İndir</a>
          <button type="button" class="btn btn-primary btn-sm" id="cal-new-appt">+ Randevu Planla</button>
        </div>
      </div>

      <div class="cal-grid-wrap">
        <div class="cal-grid">
          <div class="cal-head-row" style="grid-template-columns:${colTemplate}">
            <div class="cal-head-cell">Saat</div>
            ${columns.map(c => `
              <div class="cal-head-cell">
                <span>${esc(c.title)}</span>
                ${c.sub ? `<span class="small muted" style="font-weight:400">${esc(c.sub)}</span>` : ""}
              </div>
            `).join("")}
          </div>
          <div class="cal-body-grid" style="grid-template-columns:${colTemplate}">
            <div class="cal-time-col">${timeCells}</div>
            ${colHtml}
          </div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head">
        <div>
          <h3 class="card-title">Bekleme Listesi (${(state.waitlist || []).length})</h3>
          <div class="small muted">İptal edilen slotları hızla doldurmak için erken randevu bekleyen hastalar.</div>
        </div>
        <button type="button" class="btn btn-sm" id="add-waitlist-btn">+ Bekleme Listesine Ekle</button>
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Hasta</th><th>İstenen İşlem / Hekim</th><th>Tercih Notu</th><th>İşlem</th></tr></thead>
          <tbody>
            ${(state.waitlist || []).length ? state.waitlist.map(w => `
              <tr>
                <td><strong>${esc(w.patientName)}</strong><div class="small muted">${esc(formatPhone(w.patientPhone))}</div></td>
                <td>${esc(w.procedureName)}<div class="small muted">${esc(staffName(w.staffId))}</div></td>
                <td class="small muted">${esc(w.preferredNote || "-")}</td>
                <td style="display:flex;gap:6px">
                  <button type="button" class="btn btn-primary btn-sm wl-assign-btn" data-pt="${esc(w.patientId)}" data-st="${esc(w.staffId)}" data-wl="${esc(w.id)}">Slota Ata</button>
                  <button type="button" class="btn btn-danger btn-sm wl-del-btn" data-id="${esc(w.id)}">Kaldır</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="4" class="muted small">Bekleme listesinde hasta yok.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ==========================================
// 2. KLINIK AKIS & UNITLER
// ==========================================
function renderKokpit() {
  const m = state.metrics;
  const todayAppts = state.appointments.filter(a => a.date === state.today && a.status !== "cancelled");

  return `
    <div class="grid-4" style="margin-bottom:20px">
      <div class="card kpi-card">
        <div class="kpi-label">Koltuk Doluluk Oranı</div>
        <div class="kpi-val">%${m.chairOccupancyPct || 0}</div>
        <div class="kpi-sub">Bugün ${m.todayCount} randevu (${m.inChairCount} koltukta)</div>
      </div>
      <div class="card kpi-card">
        <div class="kpi-label">No-Show & İptal (30 Gün)</div>
        <div class="kpi-val">%${m.noShowRatePct || 0}</div>
        <div class="kpi-sub">Gelmeme ve iptal oranı</div>
      </div>
      <div class="card kpi-card">
        <div class="kpi-label">Bekleme Listesi</div>
        <div class="kpi-val">${m.waitlistCount || 0}</div>
        <div class="kpi-sub">Boşalan slota atanabilir hasta</div>
      </div>
      <div class="card kpi-card">
        <div class="kpi-label">Lab & ÜTS Kayıtları</div>
        <div class="kpi-val">${m.activeLabCount} / ${m.utsCount || 0}</div>
        <div class="kpi-sub">Aktif protez / ÜTS implant kaydı</div>
      </div>
    </div>

    <div class="grid-3" style="margin-bottom:20px">
      ${state.units.map(u => {
        const cur = u.currentAppt;
        const badgeCls = u.status === "busy" ? "badge-teal" : u.status === "waiting" ? "badge-warn" : "badge-ok";
        const badgeTxt = u.status === "busy" ? "Koltukta" : u.status === "waiting" ? "Beklemede" : "Müsait";
        return `
          <div class="unit-card ${u.status}">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong style="font-weight:500">Ünit ${u.unit} · ${esc(u.dentistName)}</strong>
              <span class="badge ${badgeCls}"><span class="status-dot ${u.status}"></span>${badgeTxt}</span>
            </div>
            ${cur ? `
              <div style="padding:10px;background:var(--surface-2);border-radius:8px;border:1px solid var(--border)">
                <div style="font-weight:600">${esc(cur.patientName)} <span class="mono small muted">${minToTime(cur.startMin)}</span></div>
                <div class="small muted">${esc((cur.procedureNames || []).join(", "))}</div>
                <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">
                  ${cur.status === "arrived" ? `<button type="button" class="btn btn-teal btn-sm appt-act" data-id="${esc(cur.id)}" data-status="in_chair">Koltuğa Al</button>` : ""}
                  ${cur.status === "in_chair" ? `<button type="button" class="btn btn-primary btn-sm appt-act" data-id="${esc(cur.id)}" data-status="completed">Tamamla</button>` : ""}
                  <button type="button" class="btn btn-sm edit-appt-btn" data-id="${esc(cur.id)}">Düzenle / Sonraki Seans</button>
                </div>
              </div>
            ` : `
              <div class="muted small" style="padding:10px 0">
                ${u.nextAppt ? `Sıradaki: <strong>${esc(u.nextAppt.patientName)}</strong> (${minToTime(u.nextAppt.startMin)})` : "Şu an koltuk boş."}
              </div>
            `}
          </div>
        `;
      }).join("")}
    </div>

    <div class="card">
      <div class="card-head" style="flex-wrap:wrap; gap: 12px;">
        <h3 class="card-title">Bugünkü Hasta Akışı</h3>
        <form id="checkin-form" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input class="input" id="checkin-q" placeholder="Telefon, ad veya kod..." style="min-height:38px;min-width:220px">
          <button type="submit" class="btn btn-primary btn-sm">Hasta Kabul</button>
        </form>
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Saat</th><th>Hasta</th><th>İşlem & Not</th><th>Hekim / Ünit</th><th>Durum</th><th>İşlem</th></tr></thead>
          <tbody>
            ${todayAppts.length ? todayAppts.map(a => {
              const st = APPT_STATUS[a.status] || APPT_STATUS.confirmed;
              return `
                <tr>
                  <td class="mono">${minToTime(a.startMin)} <span class="small muted">${a.duration}dk</span></td>
                  <td>
                    <button type="button" class="btn-ghost open-pt-btn" data-pt="${esc(a.patientId)}" style="padding:0;border:none;font-weight:600;cursor:pointer;text-align:left">${esc(a.patientName)}</button>
                    <div class="small muted">${esc(formatPhone(a.patientPhone))}</div>
                  </td>
                  <td>
                    <div>${esc((a.procedureNames || []).join(", "))} ${a.tooth ? `<span class="mono small">#${esc(a.tooth)}</span>` : ""}</div>
                    ${a.complaint || a.prepNote ? `<div class="small muted">${esc(a.complaint || a.prepNote)}</div>` : ""}
                  </td>
                  <td class="small">${esc(staffName(a.staffId))}<div class="muted">Ünit ${a.unit || 1}</div></td>
                  <td><span class="badge ${st.cls}">${st.label}</span></td>
                  <td style="display:flex;gap:6px">
                    ${a.status === "confirmed" ? `<button type="button" class="btn btn-sm appt-act" data-id="${esc(a.id)}" data-status="arrived">Geldi</button>` : ""}
                    ${a.status === "arrived" ? `<button type="button" class="btn btn-teal btn-sm appt-act" data-id="${esc(a.id)}" data-status="in_chair">Koltuğa</button>` : ""}
                    <button type="button" class="btn btn-sm edit-appt-btn" data-id="${esc(a.id)}">Planla</button>
                  </td>
                </tr>
              `;
            }).join("") : `<tr><td colspan="6" class="muted">Bugün için randevu bulunmuyor.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ==========================================
// 3. HASTALAR & ODONTOGRAM
// ==========================================
function renderHastalar() {
  const q = patientSearch.toLowerCase();
  const filtered = state.patients.filter(p =>
    !q || p.name.toLowerCase().includes(q) || String(p.phone).includes(q.replace(/\D/g, ""))
  );
  const pt = state.patients.find(p => p.id === selectedPatientId) || filtered[0] || null;
  if (pt) selectedPatientId = pt.id;

  const ptTreatments = pt ? state.treatments.filter(t => t.patientId === pt.id) : [];
  const ptAppts = pt ? state.appointments.filter(a => a.patientId === pt.id && a.status !== "cancelled").sort((a, b) => b.date.localeCompare(a.date)) : [];

  return `
    <div style="display:grid;grid-template-columns:290px minmax(0,1fr);gap:20px;align-items:start">
      <div class="card">
        <div class="card-head" style="padding:12px 14px">
          <input class="input" id="pt-search" placeholder="Hasta ara (ad, tel)..." value="${esc(patientSearch)}" style="min-height:36px">
        </div>
        <div style="max-height:70vh;overflow-y:auto">
          ${filtered.length ? filtered.map(p => {
            const active = pt && p.id === pt.id;
            const alertBadges = [
              ...(p.allergies || []).map(a => `<span class="patient-alert-badge allergy">Alerji: ${esc(a)}</span>`),
              ...(p.systemicConditions || []).map(c => `<span class="patient-alert-badge systemic">${esc(c)}</span>`)
            ].join("");
            return `
              <button type="button" class="select-pt-btn" data-id="${esc(p.id)}" style="width:100%;text-align:left;padding:12px 14px;border:none;border-bottom:1px solid var(--border);background:${active ? "var(--accent-soft)" : "var(--surface)"};cursor:pointer;transition:background var(--transition-fast)">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                  <strong style="font-size:13.5px">${esc(p.name)}</strong>
                  ${alertBadges}
                </div>
                <div class="small muted" style="margin-top:3px">${esc(formatPhone(p.phone))}</div>
              </button>
            `;
          }).join("") : `<div class="card-pad muted small">Hasta bulunamadı.</div>`}
        </div>
      </div>

      ${pt ? `
        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="card card-pad">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
              <div>
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                  <h2 style="margin:0;font-size:20px">${esc(pt.name)}</h2>
                  ${pt.bloodType ? `<span class="badge badge-neutral">${esc(pt.bloodType)}</span>` : ""}
                  ${pt.birthYear ? `<span class="small muted">${new Date().getFullYear() - pt.birthYear} yaş</span>` : ""}
                </div>
                <div class="muted small" style="margin-top:4px">${esc(formatPhone(pt.phone))} · ${pt.visitCount || 0} ziyaret</div>
                <div class="patient-alerts" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
                  ${(pt.allergies || []).map(a => `
                    <span class="alert-tag allergy" data-type="allergy" data-value="${esc(a)}">
                      Alerji: ${esc(a)}
                      <span class="remove-alert" title="Kaldır">×</span>
                    </span>
                  `).join("")}
                  ${(pt.systemicConditions || []).map(c => `
                    <span class="alert-tag systemic" data-type="systemic" data-value="${esc(c)}">
                      ${esc(c)}
                      <span class="remove-alert" title="Kaldır">×</span>
                    </span>
                  `).join("")}
                  <button type="button" class="btn btn-xs add-alert-btn" data-type="allergy" style="border-color: var(--danger); color: var(--danger);">+ Alerji Ekle</button>
                  <button type="button" class="btn btn-xs add-alert-btn" data-type="systemic" style="border-color: var(--warn); color: var(--warn);">+ Sistemik Ekle</button>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="pt-plan-appt-btn">+ Bu Hastaya Randevu Planla</button>
            </div>
            ${pt.notes ? `<div class="small" style="margin-top:12px;padding:10px 12px;background:var(--warn-soft);border:1px solid var(--warn);border-radius:var(--radius-sm)"><strong>Hasta / Anamnez Notu:</strong> ${esc(pt.notes)}</div>` : ""}
          </div>

          <div class="card card-pad">
            <div style="margin-bottom:12px">
              <h3 class="card-title">FDI 32 Diş Odontogramı</h3>
              <div class="small muted">Durum güncellemek için herhangi bir dişe tıklayın.</div>
            </div>
            ${renderOdontogram(pt.odontogram, selectedTooth)}
          </div>

          <div class="grid-2">
            <div class="card">
              <div class="card-head">
                <h3 class="card-title">Tedavi & İşlem Planı (${ptTreatments.length})</h3>
                <button type="button" class="btn btn-primary btn-sm" id="add-tr-btn">+ İşlem Ekle</button>
              </div>
              <div class="table-wrap">
                <table class="tbl">
                  <thead><tr><th>Diş</th><th>İşlem</th><th>Hekim</th><th>Durum</th></tr></thead>
                  <tbody>
                    ${ptTreatments.length ? ptTreatments.map(t => `
                      <tr>
                        <td class="mono" style="font-weight:700">#${esc(t.tooth)}</td>
                        <td>
                          <div style="font-weight:500">${esc(t.procedureName)}</div>
                          ${t.note ? `<div class="small muted">${esc(t.note)}</div>` : ""}
                        </td>
                        <td class="small">${esc(staffName(t.dentistId))}</td>
                        <td>
                          <select class="select tr-status-sel" data-id="${esc(t.id)}" style="min-height:30px;padding:2px 8px;font-size:12px">
                            <option value="planned" ${t.status === "planned" ? "selected" : ""}>Planlandı</option>
                            <option value="in_progress" ${t.status === "in_progress" ? "selected" : ""}>Devam Ediyor</option>
                            <option value="completed" ${t.status === "completed" ? "selected" : ""}>Tamamlandı</option>
                            <option value="cancelled" ${t.status === "cancelled" ? "selected" : ""}>İptal</option>
                          </select>
                        </td>
                      </tr>
                    `).join("") : `<tr><td colspan="4" class="muted small">Henüz tedavi planı yok.</td></tr>`}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <h3 class="card-title">Klinik Notlar & Randevular</h3>
              </div>
              <div class="card-pad">
                <form id="add-note-form" style="display:flex;gap:6px;margin-bottom:12px">
                  <input class="input" id="clinical-note-txt" placeholder="Klinik muayene notu ekle..." style="min-height:36px">
                  <button type="submit" class="btn btn-sm">Ekle</button>
                </form>
                <div style="display:flex;flex-direction:column;gap:8px;max-height:150px;overflow-y:auto;margin-bottom:14px">
                  ${(pt.clinicalNotes || []).length ? pt.clinicalNotes.map(n => `
                    <div style="padding:8px 10px;background:var(--surface-2);border-radius:8px;font-size:12.5px">
                      <div class="muted" style="font-size:11px">${formatDateTr(n.date)} · ${esc(n.author)}</div>
                      <div>${esc(n.text)}</div>
                    </div>
                  `).join("") : `<div class="muted small">Henüz klinik not yok.</div>`}
                </div>
                <div style="border-top:1px solid var(--border);padding-top:10px">
                  <div class="small" style="font-weight:600;margin-bottom:6px">Randevular (${ptAppts.length})</div>
                  ${ptAppts.slice(0, 5).map(a => {
                    const st = APPT_STATUS[a.status] || APPT_STATUS.confirmed;
                    return `
                      <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;font-size:12.5px;border-bottom:1px solid var(--border)">
                        <span>${formatDateTr(a.date)} ${minToTime(a.startMin)} · ${esc((a.procedureNames || []).join(", "))}</span>
                        <span class="badge ${st.cls}">${st.label}</span>
                      </div>
                    `;
                  }).join("")}
                </div>
              </div>
            </div>
          </div>
        </div>
      ` : `<div class="card card-pad muted">Sol taraftan bir hasta seçin veya yeni hasta kaydı oluşturun.</div>`}
    </div>
  `;
}

// ==========================================
// 4. LAB, HIZMETLER, EKIP, AYARLAR
// ==========================================
function renderLab() {
  return `
    <div class="card" style="margin-bottom:20px">
      <div class="card-head">
        <h3 class="card-title">Dış Laboratuvar & Protez İşleri</h3>
        <button type="button" class="btn btn-primary btn-sm" id="new-lab-btn">+ Yeni Lab İşi</button>
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Hasta</th><th>Diş</th><th>İş Türü</th><th>Laboratuvar / Renk</th><th>Teslim Tarihi</th><th>Durum</th><th></th></tr></thead>
          <tbody>
            ${state.labOrders.length ? state.labOrders.map(l => {
              const st = LAB_STATUS[l.status] || LAB_STATUS.sent;
              return `
                <tr>
                  <td><strong>${esc(patientName(l.patientId))}</strong><div class="small muted">${esc(staffName(l.dentistId))}</div></td>
                  <td class="mono">${esc(l.tooth)}</td>
                  <td>${esc(l.workType)}<div class="small muted">${esc(l.note || "")}</div></td>
                  <td>${esc(l.labName)} <span class="badge badge-neutral">${esc(l.shade)}</span></td>
                  <td>${formatDateTr(l.dueDate)}</td>
                  <td><span class="badge ${st.cls}">${st.label}</span></td>
                  <td>
                    ${st.next ? `<button type="button" class="btn btn-sm lab-adv-btn" data-id="${esc(l.id)}" data-next="${st.next}">${st.nextLabel} →</button>` : ""}
                  </td>
                </tr>
              `;
            }).join("") : `<tr><td colspan="7" class="muted">Laboratuvar kaydı bulunmuyor.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">ÜTS İmplant & Sarf Malzeme İzlenebilirlik</h3>
          <div class="small muted">2024 yönetmeliği gereği tekil UDI / Lot bildirim kayıtları.</div>
        </div>
        <button type="button" class="btn btn-teal btn-sm" id="new-uts-btn">+ ÜTS Kaydı Ekle</button>
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Tarih</th><th>Hasta / Diş</th><th>Marka & Ürün</th><th>ÜTS UDI / Lot Barkod</th><th>Hekim</th></tr></thead>
          <tbody>
            ${(state.utsRecords || []).length ? state.utsRecords.map(u => `
              <tr>
                <td>${formatDateTr(u.date)}</td>
                <td><strong>${esc(patientName(u.patientId))}</strong> <span class="mono small">#${esc(u.tooth)}</span></td>
                <td>${esc(u.brand)}<div class="small muted">${esc(u.note || "")}</div></td>
                <td class="mono small">${esc(u.udi)}</td>
                <td class="small">${esc(staffName(u.dentistId))}</td>
              </tr>
            `).join("") : `<tr><td colspan="5" class="muted small">ÜTS izlenebilirlik kaydı yok.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderTedaviler() {
  return `
    <div class="card">
      <div class="card-head">
        <h3 class="card-title">Klinik Hizmet & İşlem Kataloğu</h3>
        ${state.user.isOwner ? `<button type="button" class="btn btn-primary btn-sm" id="new-proc-btn">+ Yeni Hizmet / İşlem</button>` : ""}
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>İşlem Adı</th><th>Kategori</th><th>Varsayılan Süre</th><th>Hasta Portalı</th></tr></thead>
          <tbody>
            ${state.procedures.map(p => `
              <tr>
                <td><strong>${esc(p.name)}</strong><div class="small muted">${esc(p.description || "")}</div></td>
                <td><span class="badge badge-info">${esc(p.category)}</span></td>
                <td>${p.duration} dk</td>
                <td>
                  ${state.user.isOwner ? `
                    <button type="button" class="btn btn-sm toggle-online-proc" data-id="${esc(p.id)}" data-val="${p.onlineVisible ? 0 : 1}">
                      ${p.onlineVisible ? "Portalda Açık" : "Klinik İçi"}
                    </button>
                  ` : `<span class="badge ${p.onlineVisible ? "badge-ok" : "badge-neutral"}">${p.onlineVisible ? "Açık" : "Klinik İçi"}</span>`}
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderEkip() {
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
      <h3 style="margin:0">Hekimler ve Klinik Asistanları</h3>
      ${state.user.isOwner ? `<button type="button" class="btn btn-primary btn-sm" id="new-staff-btn">+ Personel Ekle</button>` : ""}
    </div>
    <div class="grid-3">
      ${state.staff.map(s => `
        <div class="card card-pad">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <strong>${esc(s.name)}</strong>
            <span class="badge ${s.role === "dentist" ? "badge-info" : "badge-neutral"}">${s.role === "dentist" ? `Ünit ${s.unit}` : "Asistan"}</span>
          </div>
          <div class="small muted">${esc(s.title)}</div>
          <div class="small muted" style="margin-top:6px">${esc(formatPhone(s.phone))}</div>
        </div>
      `).join("")}
    </div>
  `;
}

function renderAyarlar() {
  const c = state.clinic;
  const portalUrl = `${window.location.origin}/c/${c.slug}/randevu`;
  return `
    <div class="grid-2">
      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:14px">Klinik Bilgileri</h3>
        <form id="settings-form">
          <div class="field"><label>Klinik Adı</label><input class="input" id="set-name" value="${esc(c.name)}"></div>
          <div class="grid-2">
            <div class="field">
              <label>Kuruluş Türü (Mevzuat)</label>
              <select class="select" id="set-type">
                <option value="muayenehane" ${c.settings.clinicType === "muayenehane" ? "selected" : ""}>Muayenehane (Tek/Müşterek)</option>
                <option value="poliklinik" ${c.settings.clinicType === "poliklinik" ? "selected" : ""}>Diş Polikliniği</option>
                <option value="adsm" ${c.settings.clinicType === "adsm" ? "selected" : ""}>ADSM / Merkez</option>
              </select>
            </div>
            <div class="field">
              <label>Slot Birimi</label>
              <select class="select" id="set-step">
                <option value="10" ${c.settings.step === 10 ? "selected" : ""}>10 Dakika (Önerilen)</option>
                <option value="15" ${c.settings.step === 15 ? "selected" : ""}>15 Dakika</option>
                <option value="20" ${c.settings.step === 20 ? "selected" : ""}>20 Dakika</option>
                <option value="30" ${c.settings.step === 30 ? "selected" : ""}>30 Dakika</option>
              </select>
            </div>
          </div>
          <div class="field"><label>Alt Başlık</label><input class="input" id="set-tagline" value="${esc(c.branding.tagline)}"></div>
          <div class="grid-2">
            <div class="field"><label>Koltuk (Ünit) Sayısı</label><input class="input" id="set-units" type="number" min="1" max="12" value="${c.settings.unitsCount}"></div>
            <div class="field"><label>Klinik Telefonu</label><input class="input" id="set-phone" value="${esc(c.branding.phone)}"></div>
          </div>
          <div class="field"><label>Adres</label><input class="input" id="set-addr" value="${esc(c.branding.address)}"></div>
          <div class="field">
            <label><input type="checkbox" id="set-online" ${c.settings.onlineBookingEnabled ? "checked" : ""}> İkincil Hasta Online Randevu Portalı Aktif</label>
          </div>
          <button type="submit" class="btn btn-primary">Ayarları Kaydet</button>
        </form>
      </div>

      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:8px">Hasta Online Randevu Portalı (İkincil)</h3>
        <p class="muted small">Hastalarınızın klinik dışından randevu talep edebilmesi için bu bağlantıyı paylaşabilirsiniz.</p>
        <div class="mono small" style="padding:10px 12px;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;word-break:break-all;margin-bottom:12px">
          ${esc(portalUrl)}
        </div>
        <div style="display:flex;gap:8px">
          <a href="${esc(portalUrl)}" target="_blank" class="btn btn-sm">Portalı Aç</a>
          <button type="button" class="btn btn-sm" id="copy-portal-btn">Bağlantıyı Kopyala</button>
        </div>
      </div>
    </div>
  `;
}

function render() {
  if (!state) return;
  const el = document.getElementById("panel-content");
  if (currentTab === "takvim") el.innerHTML = renderTakvim();
  else if (currentTab === "kokpit") el.innerHTML = renderKokpit();
  else if (currentTab === "hastalar") el.innerHTML = renderHastalar();
  else if (currentTab === "lab") el.innerHTML = renderLab();
  else if (currentTab === "tedaviler") el.innerHTML = renderTedaviler();
  else if (currentTab === "ekip") el.innerHTML = renderEkip();
  else if (currentTab === "ayarlar") el.innerHTML = renderAyarlar();
}

// ==========================================
// MODALS: RANDEVU PLANLAMA & DUZENLEME
// ==========================================
function openPlanModal(prefill = {}) {
  const dentists = state.staff.filter(s => s.role === "dentist");
  const defPatientId = prefill.patientId || selectedPatientId || (state.patients[0] && state.patients[0].id);
  const defStaffId = prefill.staffId || (dentists[0] && dentists[0].id);
  const defDate = prefill.date || calDate || state.today;
  const defTime = prefill.startMin != null ? minToTime(prefill.startMin) : "10:00";
  const defUnit = prefill.unit || 1;
  const defProcIds = new Set(prefill.procedureIds || (state.procedures[0] ? [state.procedures[0].id] : []));

  openModal({
    title: prefill.isFollowUp ? "Gelecek Randevu / Kontrol Planla" : "Yeni Randevu & İşlem Planla",
    bodyHtml: `
      <form id="m-plan-form">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <label style="font-size:12.5px;font-weight:600;color:var(--ink-2)">Hasta Seçimi</label>
          <button type="button" class="btn btn-ghost btn-sm" id="toggle-new-pt-inline" style="min-height:26px;padding:0 8px">+ Yeni Hasta Ekle</button>
        </div>
        <div id="existing-pt-wrap" class="field">
          <select class="select" id="m-ap-pt">
            ${state.patients.map(p => `<option value="${esc(p.id)}" ${p.id === defPatientId ? "selected" : ""}>${esc(p.name)} (${esc(formatPhone(p.phone))})</option>`).join("")}
          </select>
        </div>
        <div id="inline-pt-wrap" class="grid-2 hidden" style="margin-bottom:12px">
          <div class="field" style="margin:0"><label>Yeni Hasta Adı</label><input class="input" id="m-ap-new-name" placeholder="Ad Soyad"></div>
          <div class="field" style="margin:0"><label>Telefon (5xx...)</label><input class="input" id="m-ap-new-phone" placeholder="532 000 00 00"></div>
        </div>

        <div class="grid-3" style="gap:12px">
          <div class="field" style="margin-bottom:0">
            <label>Hekim</label>
            <select class="select" id="m-ap-st" style="min-height:38px">
              ${dentists.map(d => `<option value="${esc(d.id)}" ${d.id === defStaffId ? "selected" : ""}>${esc(d.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field" style="margin-bottom:0"><label>Ünit</label><input class="input" id="m-ap-unit" type="number" min="1" max="12" value="${defUnit}" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Diş / Bölge</label><input class="input" id="m-ap-tooth" value="${esc(prefill.tooth || "")}" placeholder="Örn: 16, Üst Çene" style="min-height:38px"></div>
        </div>

        <div class="grid-3" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Tarih</label><input class="input" id="m-ap-date" type="date" value="${esc(defDate)}" required style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Saat</label><input class="input" id="m-ap-time" type="time" value="${esc(defTime)}" required style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0">
            <label>Süre (dk)</label>
            <input class="input" id="m-ap-dur" type="number" min="10" max="240" step="10" value="${prefill.duration || 30}" style="min-height:38px">
          </div>
        </div>

        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0">
            <label>Başvuru / Kurum Türü</label>
            <select class="select" id="m-ap-cov" style="min-height:38px">
              <option value="Bireysel">Bireysel</option>
              <option value="Anlaşmalı Kurum">Anlaşmalı Kurum</option>
              <option value="Özel Sigorta">Özel Sağlık Sigortası</option>
            </select>
          </div>
          <div class="field" style="margin-bottom:0">
            <label>e-Rıza / Onam Durumu</label>
            <select class="select" id="m-ap-cons" style="min-height:38px">
              <option value="Alınmadı">Alınmadı</option>
              <option value="SMS/e-Nabız Onaylı">SMS / e-Nabız Onaylı</option>
              <option value="Islak İmzalı">Islak İmzalı</option>
            </select>
          </div>
        </div>

        <div class="field" style="margin-bottom:14px">
          <label>İşlem / Hizmetler (Birden fazla seçilebilir)</label>
          <div class="proc-check-grid" id="m-ap-procs">
            ${state.procedures.map(p => `
              <label class="proc-check-item">
                <input type="checkbox" value="${esc(p.id)}" data-dur="${p.duration}" ${defProcIds.has(p.id) ? "checked" : ""}>
                <span>${esc(p.name)} <span class="muted">(${p.duration}dk)</span></span>
              </label>
            `).join("")}
          </div>
        </div>

        <div class="field" style="margin-bottom:14px"><label>Hasta / Müşteri Notu</label><input class="input" id="m-ap-note" value="${esc(prefill.complaint || "")}" placeholder="Örn: Öğleden sonra müsait, hassasiyet şikayeti" style="min-height:38px"></div>
        <div class="field" style="margin-bottom:14px"><label>Klinik Hazırlık Notu</label><input class="input" id="m-ap-prep" value="${esc(prefill.prepNote || "")}" placeholder="Örn: Panoramik röntgen hazırla, ölçü kaşığı" style="min-height:38px"></div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">Randevuyu Planla</button>
      </form>
    `
  });

  let useInlinePt = false;
  document.getElementById("toggle-new-pt-inline").addEventListener("click", e => {
    useInlinePt = !useInlinePt;
    document.getElementById("existing-pt-wrap").classList.toggle("hidden", useInlinePt);
    document.getElementById("inline-pt-wrap").classList.toggle("hidden", !useInlinePt);
    e.target.textContent = useInlinePt ? "Kayıtlı Hastadan Seç" : "+ Yeni Hasta Ekle";
  });

  const procBox = document.getElementById("m-ap-procs");
  procBox.addEventListener("change", () => {
    const checked = [...procBox.querySelectorAll("input:checked")];
    const sum = checked.reduce((s, el) => s + (Number(el.dataset.dur) || 30), 0);
    if (sum > 0) document.getElementById("m-ap-dur").value = sum;
  });

  document.getElementById("m-plan-form").addEventListener("submit", async e => {
    e.preventDefault();
    const [hh, mm] = document.getElementById("m-ap-time").value.split(":").map(Number);
    const procedureIds = [...procBox.querySelectorAll("input:checked")].map(el => el.value);
    const body = {
      staffId: document.getElementById("m-ap-st").value,
      unit: document.getElementById("m-ap-unit").value,
      tooth: document.getElementById("m-ap-tooth").value,
      date: document.getElementById("m-ap-date").value,
      startMin: (hh || 10) * 60 + (mm || 0),
      duration: document.getElementById("m-ap-dur").value,
      procedureIds,
      coverageType: document.getElementById("m-ap-cov").value,
      consentStatus: document.getElementById("m-ap-cons").value,
      complaint: document.getElementById("m-ap-note").value,
      prepNote: document.getElementById("m-ap-prep").value
    };
    if (useInlinePt) {
      body.newPatientName = document.getElementById("m-ap-new-name").value;
      body.newPatientPhone = document.getElementById("m-ap-new-phone").value;
    } else {
      body.patientId = document.getElementById("m-ap-pt").value;
    }
    try {
      await api("/api/manage/appointments", { method: "POST", body });
      closeModal();
      toast("Randevu planlandı.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

function openEditApptModal(apptId) {
  const a = state.appointments.find(x => x.id === apptId);
  if (!a) return;
  const dentists = state.staff.filter(s => s.role === "dentist");
  const curProcs = new Set(a.procedureIds || []);

  openModal({
    title: `${a.patientName} — Randevu & Planlama`,
    bodyHtml: `
      <form id="m-edit-ap-form">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding:10px 12px;background:var(--surface-2);border-radius:var(--radius-sm);border:1px solid var(--border)">
          <div>
            <strong>${esc(a.patientName)}</strong>
            <div class="small muted">${esc(formatPhone(a.patientPhone))}</div>
          </div>
          <button type="button" class="btn btn-sm" id="jump-pt-card">Hasta Kartı / Odontogram</button>
        </div>

        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0">
            <label>Durum</label>
            <select class="select" id="e-ap-status" style="min-height:38px">
              <option value="confirmed" ${a.status === "confirmed" ? "selected" : ""}>Planlandı</option>
              <option value="arrived" ${a.status === "arrived" ? "selected" : ""}>Geldi / Beklemede</option>
              <option value="in_chair" ${a.status === "in_chair" ? "selected" : ""}>Koltukta</option>
              <option value="completed" ${a.status === "completed" ? "selected" : ""}>Tamamlandı</option>
              <option value="cancelled" ${a.status === "cancelled" ? "selected" : ""}>İptal</option>
              <option value="no_show" ${a.status === "no_show" ? "selected" : ""}>Gelmedi</option>
            </select>
          </div>
          <div class="field" style="margin-bottom:0"><label>Diş / Bölge</label><input class="input" id="e-ap-tooth" value="${esc(a.tooth || "")}" placeholder="16" style="min-height:38px"></div>
        </div>

        <div class="grid-3" style="gap:12px">
          <div class="field" style="margin-bottom:0">
            <label>Hekim</label>
            <select class="select" id="e-ap-st" style="min-height:38px">
              ${dentists.map(d => `<option value="${esc(d.id)}" ${d.id === a.staffId ? "selected" : ""}>${esc(d.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field" style="margin-bottom:0"><label>Ünit</label><input class="input" id="e-ap-unit" type="number" min="1" max="12" value="${a.unit || 1}" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Süre (dk)</label><input class="input" id="e-ap-dur" type="number" min="15" max="240" step="15" value="${a.duration || 30}" style="min-height:38px"></div>
        </div>

        <div class="grid-3" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Tarih</label><input class="input" id="e-ap-date" type="date" value="${esc(a.date)}" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Saat</label><input class="input" id="e-ap-time" type="time" value="${esc(minToTime(a.startMin))}" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Gerçekleşen (dk)</label><input class="input" id="e-ap-actual" type="number" min="5" max="300" value="${a.actualDuration || ""}" placeholder="Ölçüm" style="min-height:38px"></div>
        </div>

        <div class="grid-3" style="gap:12px">
          <div class="field" style="margin-bottom:0">
            <label>Kurum / Provizyon</label>
            <select class="select" id="e-ap-cov" style="min-height:38px">
              <option value="Bireysel" ${(a.coverageType || "Bireysel") === "Bireysel" ? "selected" : ""}>Bireysel</option>
              <option value="Anlaşmalı Kurum" ${a.coverageType === "Anlaşmalı Kurum" ? "selected" : ""}>Anlaşmalı Kurum</option>
              <option value="Özel Sigorta" ${a.coverageType === "Özel Sigorta" ? "selected" : ""}>Özel Sigorta</option>
            </select>
          </div>
          <div class="field" style="margin-bottom:0">
            <label>e-Rıza (Onam)</label>
            <select class="select" id="e-ap-cons" style="min-height:38px">
              <option value="Alınmadı" ${(a.consentStatus || "Alınmadı") === "Alınmadı" ? "selected" : ""}>Alınmadı</option>
              <option value="SMS/e-Nabız Onaylı" ${a.consentStatus === "SMS/e-Nabız Onaylı" ? "selected" : ""}>SMS / e-Nabız Onaylı</option>
              <option value="Islak İmzalı" ${a.consentStatus === "Islak İmzalı" ? "selected" : ""}>Islak İmzalı</option>
            </select>
          </div>
          <div class="field" style="margin-bottom:0">
            <label>Hatırlatma (İYS)</label>
            <select class="select" id="e-ap-rem" style="min-height:38px">
              <option value="Gönderilmedi" ${(a.reminderStatus || "Gönderilmedi") === "Gönderilmedi" ? "selected" : ""}>Gönderilmedi</option>
              <option value="SMS Gönderildi" ${a.reminderStatus === "SMS Gönderildi" ? "selected" : ""}>SMS Gönderildi</option>
              <option value="WhatsApp Gönderildi" ${a.reminderStatus === "WhatsApp Gönderildi" ? "selected" : ""}>WhatsApp Gönderildi</option>
              <option value="Hasta Onayladı" ${a.reminderStatus === "Hasta Onayladı" ? "selected" : ""}>Hasta Onayladı</option>
            </select>
          </div>
        </div>

        <div class="field" style="margin-bottom:14px">
          <label>İşlem / Hizmetler</label>
          <div class="proc-check-grid" id="e-ap-procs">
            ${state.procedures.map(p => `
              <label class="proc-check-item">
                <input type="checkbox" value="${esc(p.id)}" ${curProcs.has(p.id) ? "checked" : ""}>
                <span>${esc(p.name)}</span>
              </label>
            `).join("")}
          </div>
        </div>

        <div class="field" style="margin-bottom:14px"><label>Hasta / Müşteri Notu</label><input class="input" id="e-ap-note" value="${esc(a.complaint || "")}" style="min-height:38px"></div>
        <div class="field" style="margin-bottom:14px"><label>Klinik Hazırlık Notu</label><input class="input" id="e-ap-prep" value="${esc(a.prepNote || "")}" style="min-height:38px"></div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">Değişiklikleri Kaydet</button>
      </form>

      <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
        <div class="small" style="font-weight:600;margin-bottom:8px">Gelecek Randevu / Kontrol Seansı Planla</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm followup-btn" data-days="7">+7 Gün Sonra</button>
          <button type="button" class="btn btn-sm followup-btn" data-days="14">+14 Gün Sonra</button>
          <button type="button" class="btn btn-sm followup-btn" data-days="30">+1 Ay Sonra</button>
          <button type="button" class="btn btn-teal btn-sm followup-btn" data-days="1">Özel Tarih Seç</button>
        </div>
      </div>
    `
  });

  document.getElementById("jump-pt-card").addEventListener("click", () => {
    closeModal();
    selectedPatientId = a.patientId;
    setTab("hastalar");
  });

  document.querySelectorAll(".followup-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const days = Number(btn.dataset.days) || 7;
      openPlanModal({
        isFollowUp: true,
        patientId: a.patientId,
        staffId: a.staffId,
        unit: a.unit,
        tooth: a.tooth,
        date: addDaysIso(a.date, days),
        startMin: a.startMin,
        procedureIds: a.procedureIds,
        complaint: `Kontrol / Devam seansı (${(a.procedureNames || []).join(", ")})`
      });
    });
  });

  document.getElementById("m-edit-ap-form").addEventListener("submit", async e => {
    e.preventDefault();
    const [hh, mm] = document.getElementById("e-ap-time").value.split(":").map(Number);
    const procedureIds = [...document.querySelectorAll("#e-ap-procs input:checked")].map(el => el.value);
    try {
      await api(`/api/manage/appointments/${encodeURIComponent(a.id)}`, {
        method: "PATCH",
        body: {
          status: document.getElementById("e-ap-status").value,
          tooth: document.getElementById("e-ap-tooth").value,
          staffId: document.getElementById("e-ap-st").value,
          unit: document.getElementById("e-ap-unit").value,
          duration: document.getElementById("e-ap-dur").value,
          actualDuration: document.getElementById("e-ap-actual").value || null,
          coverageType: document.getElementById("e-ap-cov").value,
          consentStatus: document.getElementById("e-ap-cons").value,
          reminderStatus: document.getElementById("e-ap-rem").value,
          date: document.getElementById("e-ap-date").value,
          startMin: (hh || 10) * 60 + (mm || 0),
          procedureIds,
          complaint: document.getElementById("e-ap-note").value,
          prepNote: document.getElementById("e-ap-prep").value
        }
      });
      closeModal();
      toast("Randevu güncellendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

function openNewPatientModal() {
  openModal({
    title: "Yeni Hasta Kaydı",
    bodyHtml: `
      <form id="m-pt-form">
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Ad Soyad</label><input class="input" id="m-pt-name" required style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Telefon (5xx...)</label><input class="input" id="m-pt-phone" required placeholder="532 000 00 00" style="min-height:38px"></div>
        </div>
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Doğum Yılı</label><input class="input" id="m-pt-year" type="number" placeholder="1990" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Kan Grubu</label><input class="input" id="m-pt-blood" placeholder="A Rh+" style="min-height:38px"></div>
        </div>
        <div class="field" style="margin-bottom:14px"><label>Alerjiler (virgülle ayırın)</label><input class="input" id="m-pt-allergy" placeholder="Penisilin, Lateks" style="min-height:38px"></div>
        <div class="field" style="margin-bottom:14px"><label>Sistemik Hastalıklar</label><input class="input" id="m-pt-sys" placeholder="Diyabet, Hipertansiyon" style="min-height:38px"></div>
        <div class="field" style="margin-bottom:14px"><label>Anamnez / Hasta Notu</label><textarea class="textarea" id="m-pt-notes" style="min-height:80px"></textarea></div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">Hasta Kartını Oluştur</button>
      </form>
    `
  });
  document.getElementById("m-pt-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const res = await api("/api/manage/patients", {
        method: "POST",
        body: {
          name: document.getElementById("m-pt-name").value,
          phone: document.getElementById("m-pt-phone").value,
          birthYear: document.getElementById("m-pt-year").value || null,
          bloodType: document.getElementById("m-pt-blood").value,
          allergies: document.getElementById("m-pt-allergy").value,
          systemicConditions: document.getElementById("m-pt-sys").value,
          notes: document.getElementById("m-pt-notes").value
        }
      });
      closeModal();
      selectedPatientId = res.patient.id;
      toast("Hasta kartı oluşturuldu.", "ok");
      await loadState();
      setTab("hastalar");
    } catch (err) { toast(err.message, "err"); }
  });
}

function openToothModal(toothNum) {
  const pt = state.patients.find(p => p.id === selectedPatientId);
  if (!pt) return;
  const cur = (pt.odontogram && pt.odontogram[toothNum]) || { status: "healthy", note: "" };
  openModal({
    title: `Diş #${toothNum} — ${pt.name}`,
    bodyHtml: `
      <form id="m-tooth-form">
        <div class="field" style="margin-bottom:14px">
          <label>Diş Durumu</label>
          <select class="select" id="m-th-status" style="min-height:38px">
            ${TOOTH_STATUSES.map(s => `<option value="${s.id}" ${cur.status === s.id ? "selected" : ""}>${esc(s.label)}</option>`).join("")}
          </select>
        </div>
        <div class="field" style="margin-bottom:14px"><label>Klinik Not</label><input class="input" id="m-th-note" value="${esc(cur.note || "")}" style="min-height:38px"></div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">Diş Durumunu Kaydet</button>
      </form>
    `
  });
}
  document.getElementById("m-tooth-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api(`/api/manage/patients/${encodeURIComponent(pt.id)}/tooth`, {
        method: "PUT",
        body: { tooth: toothNum, status: document.getElementById("m-th-status").value, note: document.getElementById("m-th-note").value }
      });
      closeModal();
      toast(`Diş #${toothNum} güncellendi.`, "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

function openAddTreatmentModal() {
  const pt = state.patients.find(p => p.id === selectedPatientId);
  const dentists = state.staff.filter(s => s.role === "dentist");
  openModal({
    title: `İşlem Planına Ekle — ${pt.name}`,
    bodyHtml: `
      <form id="m-tr-form">
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Diş No (FDI)</label><input class="input" id="m-tr-tooth" value="${esc(selectedTooth || "16")}" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0">
            <label>Hekim</label>
            <select class="select" id="m-tr-doc" style="min-height:38px">${dentists.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select>
          </div>
        </div>
        <div class="field" style="margin-bottom:14px">
          <label>İşlem</label>
          <select class="select" id="m-tr-proc" style="min-height:38px">${state.procedures.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select>
        </div>
        <div class="field" style="margin-bottom:14px"><label>Not</label><input class="input" id="m-tr-note" placeholder="Seans notu" style="min-height:38px"></div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">İşlem Planına Ekle</button>
      </form>
    `
  });
}
  document.getElementById("m-tr-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api("/api/manage/treatments", {
        method: "POST",
        body: {
          patientId: pt.id,
          tooth: document.getElementById("m-tr-tooth").value,
          dentistId: document.getElementById("m-tr-doc").value,
          procedureId: document.getElementById("m-tr-proc").value,
          note: document.getElementById("m-tr-note").value
        }
      });
      closeModal();
      toast("İşlem planına eklendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

function openNewLabModal() {
  const dentists = state.staff.filter(s => s.role === "dentist");
  openModal({
    title: "Yeni Laboratuvar / Protez İşi",
    bodyHtml: `
      <form id="m-lab-form">
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Hasta</label><select class="select" id="m-lab-pt" style="min-height:38px">${state.patients.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></div>
          <div class="field" style="margin-bottom:0"><label>Hekim</label><select class="select" id="m-lab-doc" style="min-height:38px">${dentists.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select></div>
        </div>
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>İş Türü</label><input class="input" id="m-lab-type" required placeholder="Zirkonyum Kuron" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Diş No</label><input class="input" id="m-lab-tooth" placeholder="11, 21" style="min-height:38px"></div>
        </div>
        <div class="grid-3" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Laboratuvar</label><input class="input" id="m-lab-name" value="Nova Dental Lab" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Renk</label><input class="input" id="m-lab-shade" value="A2" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Teslim Tarihi</label><input class="input" id="m-lab-due" type="date" value="${esc(state.today)}" style="min-height:38px"></div>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">Lab Kaydını Oluştur</button>
      </form>
    `
  });
}
  document.getElementById("m-lab-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api("/api/manage/lab", {
        method: "POST",
        body: {
          patientId: document.getElementById("m-lab-pt").value,
          dentistId: document.getElementById("m-lab-doc").value,
          workType: document.getElementById("m-lab-type").value,
          tooth: document.getElementById("m-lab-tooth").value,
          labName: document.getElementById("m-lab-name").value,
          shade: document.getElementById("m-lab-shade").value,
          dueDate: document.getElementById("m-lab-due").value
        }
      });
      closeModal();
      toast("Lab işi eklendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

function openNewProcModal() {
  openModal({
    title: "Yeni Hizmet / İşlem Ekle",
    bodyHtml: `
      <form id="m-proc-form">
        <div class="field" style="margin-bottom:14px"><label>İşlem Adı</label><input class="input" id="m-pr-name" required placeholder="Örn: E-max Lamina" style="min-height:38px"></div>
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Kategori</label><input class="input" id="m-pr-cat" value="Protez" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Varsayılan Süre (dk)</label><input class="input" id="m-pr-dur" type="number" value="45" style="min-height:38px"></div>
        </div>
        <div class="field" style="margin-bottom:14px"><label>Açıklama</label><input class="input" id="m-pr-desc" placeholder="Kısa klinik açıklaması" style="min-height:38px"></div>
        <div class="field" style="margin-bottom:14px"><label><input type="checkbox" id="m-pr-on" checked> Online Hasta Portalında Göster</label></div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">İşlemi Ekle</button>
      </form>
    `
  });
}
  document.getElementById("m-proc-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api("/api/manage/procedures", {
        method: "POST",
        body: {
          name: document.getElementById("m-pr-name").value,
          category: document.getElementById("m-pr-cat").value,
          duration: document.getElementById("m-pr-dur").value,
          description: document.getElementById("m-pr-desc").value,
          onlineVisible: document.getElementById("m-pr-on").checked ? 1 : 0
        }
      });
      closeModal();
      toast("Hizmet eklendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

function openNewStaffModal() {
  openModal({
    title: "Yeni Hekim / Asistan Ekle",
    bodyHtml: `
      <form id="m-st-form">
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Ad Soyad</label><input class="input" id="m-st-name" required placeholder="Dt. Ayşe Kaya" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0">
            <label>Rol</label>
            <select class="select" id="m-st-role" style="min-height:38px"><option value="dentist">Diş Hekimi</option><option value="assistant">Klinik Asistanı</option></select>
          </div>
        </div>
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Uzmanlık / Ünvan</label><input class="input" id="m-st-title" placeholder="Endodonti Uzmanı" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Ünit No</label><input class="input" id="m-st-unit" type="number" min="0" max="12" value="1" style="min-height:38px"></div>
        </div>
        <div class="field" style="margin-bottom:14px"><label>Kullanıcı Adı</label><input class="input" id="m-st-user" placeholder="dt.ayse" style="min-height:38px"></div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">Personel Oluştur</button>
      </form>
    `
  });
}
  document.getElementById("m-st-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const res = await api("/api/manage/staff", {
        method: "POST",
        body: {
          name: document.getElementById("m-st-name").value,
          role: document.getElementById("m-st-role").value,
          title: document.getElementById("m-st-title").value,
          unit: document.getElementById("m-st-unit").value,
          username: document.getElementById("m-st-user").value
        }
      });
      openModal({
        title: "Personel Hesabı Hazır",
        bodyHtml: `<div class="card card-pad mono" style="background:var(--surface-2)"><div>Kullanıcı Adı: <strong>${esc(res.credentials.username)}</strong></div><div>Geçici Şifre: <strong>${esc(res.credentials.password)}</strong></div></div>`
      });
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

function openBlockModal() {
  const dentists = state.staff.filter(s => s.role === "dentist");
  openModal({
    title: "Takvim Bloğu Ekle (Acil / Yeni Hasta / Kapalı)",
    bodyHtml: `
      <form id="m-blk-form">
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0">
            <label>Blok Türü</label>
            <select class="select" id="m-blk-type" style="min-height:38px">
              <option value="acil">Acil İşlem Bloğu</option>
              <option value="yeni_hasta">Yeni Hasta Bloğu</option>
              <option value="kapali">Kapalı / Sterilizasyon</option>
            </select>
          </div>
          <div class="field" style="margin-bottom:0"><label>Başlık</label><input class="input" id="m-blk-title" value="Acil / Yeni Hasta Bloğu" required style="min-height:38px"></div>
        </div>
        <div class="grid-3" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Tarih</label><input class="input" id="m-blk-date" type="date" value="${esc(calDate || state.today)}" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Saat</label><input class="input" id="m-blk-time" type="time" value="11:30" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Süre (dk)</label><input class="input" id="m-blk-dur" type="number" min="10" step="10" value="30" style="min-height:38px"></div>
        </div>
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Ünit No</label><input class="input" id="m-blk-unit" type="number" min="1" max="12" value="1" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Hekim</label><select class="select" id="m-blk-st" style="min-height:38px">${dentists.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select></div>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">Bloğu Ekle</button>
      </form>
    `
  });
}
  document.getElementById("m-blk-form").addEventListener("submit", async e => {
    e.preventDefault();
    const [hh, mm] = document.getElementById("m-blk-time").value.split(":").map(Number);
    try {
      await api("/api/manage/blocks", {
        method: "POST",
        body: {
          type: document.getElementById("m-blk-type").value,
          title: document.getElementById("m-blk-title").value,
          date: document.getElementById("m-blk-date").value,
          startMin: (hh || 11) * 60 + (mm || 0),
          duration: document.getElementById("m-blk-dur").value,
          unit: document.getElementById("m-blk-unit").value,
          staffId: document.getElementById("m-blk-st").value
        }
      });
      closeModal();
      toast("Takvim bloğu eklendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

function openWaitlistModal() {
  const dentists = state.staff.filter(s => s.role === "dentist");
  openModal({
    title: "Bekleme Listesine Hasta Ekle",
    bodyHtml: `
      <form id="m-wl-form">
        <div class="field" style="margin-bottom:14px"><label>Hasta</label><select class="select" id="m-wl-pt" style="min-height:38px">${state.patients.map(p => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(formatPhone(p.phone))})</option>`).join("")}</select></div>
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Hekim</label><select class="select" id="m-wl-st" style="min-height:38px">${dentists.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select></div>
          <div class="field" style="margin-bottom:0"><label>İşlem</label><select class="select" id="m-wl-pr" style="min-height:38px">${state.procedures.map(p => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join("")}</select></div>
        </div>
        <div class="field" style="margin-bottom:14px"><label>Müsaitlik / Tercih Notu</label><input class="input" id="m-wl-note" placeholder="Örn: Öğleden sonra iptal olursa gelebilir" style="min-height:38px"></div>
        <button type="submit" class="btn btn-primary" style="width:100%;min-height:42px;margin-top:4px">Listeye Ekle</button>
      </form>
    `
  });
}
  document.getElementById("m-wl-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api("/api/manage/waitlist", {
        method: "POST",
        body: {
          patientId: document.getElementById("m-wl-pt").value,
          staffId: document.getElementById("m-wl-st").value,
          procedureName: document.getElementById("m-wl-pr").value,
          preferredNote: document.getElementById("m-wl-note").value
        }
      });
      closeModal();
      toast("Bekleme listesine eklendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

function openUtsModal() {
  const dentists = state.staff.filter(s => s.role === "dentist");
  openModal({
    title: "ÜTS İmplant & Malzeme İzlenebilirlik Kaydı",
    bodyHtml: `
      <form id="m-uts-form">
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Hasta</label><select class="select" id="m-uts-pt" style="min-height:38px">${state.patients.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></div>
          <div class="field" style="margin-bottom:0"><label>Hekim</label><select class="select" id="m-uts-st" style="min-height:38px">${dentists.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select></div>
        </div>
        <div class="grid-2" style="gap:12px">
          <div class="field" style="margin-bottom:0"><label>Marka & Ürün</label><input class="input" id="m-uts-brand" required placeholder="Örn: Straumann BLX 4.1x10" style="min-height:38px"></div>
          <div class="field" style="margin-bottom:0"><label>Diş No</label><input class="input" id="m-uts-tooth" placeholder="36" style="min-height:38px"></div>
        </div>
        <div class="field" style="margin-bottom:14px"><label>ÜTS UDI / Lot Barkod Numarası</label><input class="input mono" id="m-uts-udi" required placeholder="(01)07640123456789(10)LOT..." style="min-height:38px"></div>
        <div class="field" style="margin-bottom:14px"><label>Not</label><input class="input" id="m-uts-note" placeholder="ÜTS tekil bildirim yapıldı" style="min-height:38px"></div>
        <button type="submit" class="btn btn-teal" style="width:100%;min-height:42px;margin-top:4px">ÜTS Kaydını Oluştur</button>
      </form>
    `
  });
}
  document.getElementById("m-uts-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api("/api/manage/uts", {
        method: "POST",
        body: {
          patientId: document.getElementById("m-uts-pt").value,
          dentistId: document.getElementById("m-uts-st").value,
          brand: document.getElementById("m-uts-brand").value,
          tooth: document.getElementById("m-uts-tooth").value,
          udi: document.getElementById("m-uts-udi").value,
          note: document.getElementById("m-uts-note").value
        }
      });
      closeModal();
      toast("ÜTS kaydı eklendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  });
}

// ==========================================
// EVENT DELEGATION
// ==========================================
document.addEventListener("click", async e => {
  const navBtn = e.target.closest("[data-tab]");
  if (navBtn) return setTab(navBtn.dataset.tab);

  if (e.target.id === "quick-patient-btn") return openNewPatientModal();
  if (e.target.id === "quick-appt-btn" || e.target.id === "cal-new-appt") return openPlanModal();
  if (e.target.id === "pt-plan-appt-btn") return openPlanModal({ patientId: selectedPatientId });
  if (e.target.id === "add-tr-btn") return openAddTreatmentModal();
  if (e.target.id === "new-lab-btn") return openNewLabModal();
  if (e.target.id === "new-uts-btn") return openUtsModal();
  if (e.target.id === "add-block-btn") return openBlockModal();
  if (e.target.id === "add-waitlist-btn") return openWaitlistModal();
  if (e.target.id === "new-proc-btn") return openNewProcModal();
  if (e.target.id === "new-staff-btn") return openNewStaffModal();

  if (e.target.id === "cal-prev") { calDate = addDaysIso(calDate, calView === "week" ? -7 : -1); return render(); }
  if (e.target.id === "cal-next") { calDate = addDaysIso(calDate, calView === "week" ? 7 : 1); return render(); }
  if (e.target.id === "cal-today") { calDate = state.today; return render(); }
  if (e.target.id === "view-unit-btn") { calView = "unit"; return render(); }
  if (e.target.id === "view-day-btn") { calView = "day"; return render(); }
  if (e.target.id === "view-week-btn") { calView = "week"; return render(); }

  const delBlk = e.target.closest(".del-block-btn");
  if (delBlk) {
    e.stopPropagation();
    await api(`/api/manage/blocks/${encodeURIComponent(delBlk.dataset.id)}`, { method: "DELETE" });
    toast("Blok kaldırıldı.", "ok");
    await loadState();
    return render();
  }

  const wlAssign = e.target.closest(".wl-assign-btn");
  if (wlAssign) {
    return openPlanModal({ patientId: wlAssign.dataset.pt, staffId: wlAssign.dataset.st });
  }

  const wlDel = e.target.closest(".wl-del-btn");
  if (wlDel) {
    await api(`/api/manage/waitlist/${encodeURIComponent(wlDel.dataset.id)}`, { method: "DELETE" });
    toast("Bekleme listesinden çıkarıldı.", "ok");
    await loadState();
    return render();
  }

  if (e.target.closest("#logout-btn")) {
    await api("/api/auth/logout", { method: "POST" });
    window.location.href = `/c/${slug}/giris`;
    return;
  }

  const calSlot = e.target.closest(".cal-slot");
  if (calSlot) {
    return openPlanModal({
      date: calSlot.dataset.date,
      startMin: Number(calSlot.dataset.min),
      staffId: calSlot.dataset.staff,
      unit: Number(calSlot.dataset.unit) || 1
    });
  }

  const calEvent = e.target.closest(".cal-event");
  if (calEvent) return openEditApptModal(calEvent.dataset.apptId);

  const editApptBtn = e.target.closest(".edit-appt-btn");
  if (editApptBtn) return openEditApptModal(editApptBtn.dataset.id);

  const openPt = e.target.closest(".open-pt-btn");
  if (openPt) { selectedPatientId = openPt.dataset.pt; return setTab("hastalar"); }

  const selPt = e.target.closest(".select-pt-btn");
  if (selPt) { selectedPatientId = selPt.dataset.id; selectedTooth = null; return render(); }

  const toothBtn = e.target.closest(".tooth-btn");
  if (toothBtn) { selectedTooth = toothBtn.dataset.tooth; return openToothModal(selectedTooth); }

  const apptAct = e.target.closest(".appt-act");
  if (apptAct) {
    try {
      await api(`/api/manage/appointments/${encodeURIComponent(apptAct.dataset.id)}`, {
        method: "PATCH", body: { status: apptAct.dataset.status }
      });
      toast("Randevu durumu güncellendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  }

  const labAdv = e.target.closest(".lab-adv-btn");
  if (labAdv) {
    try {
      await api(`/api/manage/lab/${encodeURIComponent(labAdv.dataset.id)}`, {
        method: "PATCH", body: { status: labAdv.dataset.next }
      });
      toast("Lab durumu güncellendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  }

  const togProc = e.target.closest(".toggle-online-proc");
  if (togProc) {
    try {
      await api(`/api/manage/procedures/${encodeURIComponent(togProc.dataset.id)}`, {
        method: "PATCH", body: { onlineVisible: Number(togProc.dataset.val) }
      });
      toast("Hizmet güncellendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  }

  if (e.target.id === "copy-portal-btn") {
    const url = `${window.location.origin}/c/${state.clinic.slug}/randevu`;
    navigator.clipboard.writeText(url).then(() => toast("Bağlantı kopyalandı.", "ok"));
  }

  // Remove alert tag (allergy/systemic)
  const removeAlert = e.target.closest(".remove-alert");
  if (removeAlert) {
    e.stopPropagation();
    const tag = removeAlert.closest(".alert-tag");
    if (!tag || !selectedPatientId) return;
    const type = tag.dataset.type;
    const value = tag.dataset.value;
    const pt = state.patients.find(p => p.id === selectedPatientId);
    if (!pt) return;
    const arr = type === "allergy" ? (pt.allergies || []) : (pt.systemicConditions || []);
    const updated = arr.filter(v => v !== value);
    try {
      await api(`/api/manage/patients/${encodeURIComponent(selectedPatientId)}`, {
        method: "PATCH",
        body: type === "allergy" ? { allergies: updated } : { systemicConditions: updated }
      });
      toast(`${type === "allergy" ? "Alerji" : "Sistemik hastalık"} kaldırıldı.`, "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
    return;
  }

  // Add alert tag
  const addAlertBtn = e.target.closest(".add-alert-btn");
  if (addAlertBtn) {
    const type = addAlertBtn.dataset.type; // "allergy" or "systemic"
    const label = type === "allergy" ? "Alerji" : "Sistemik hastalık";
    const placeholder = type === "allergy" ? "Örn: Penisilin, Lateks" : "Örn: Diyabet, Hipertansiyon";
    openModal({
      title: `${label} Ekle`,
      bodyHtml: `
        <form id="m-add-alert-form">
          <div class="field"><label>${label}</label><input class="input" id="m-alert-value" placeholder="${placeholder}" required></div>
          <button type="submit" class="btn btn-primary" style="width:100%">${label} Ekle</button>
        </form>
      `
    });
    document.getElementById("m-add-alert-form").addEventListener("submit", async ev => {
      ev.preventDefault();
      const value = document.getElementById("m-alert-value").value.trim();
      if (!value) return;
      const pt = state.patients.find(p => p.id === selectedPatientId);
      if (!pt) return;
      const arr = type === "allergy" ? (pt.allergies || []) : (pt.systemicConditions || []);
      if (arr.includes(value)) { toast("Bu kayıt zaten mevcut.", "err"); return; }
      const updated = [...arr, value];
      try {
        await api(`/api/manage/patients/${encodeURIComponent(selectedPatientId)}`, {
          method: "PATCH",
          body: type === "allergy" ? { allergies: updated } : { systemicConditions: updated }
        });
        closeModal();
        toast(`${label} eklendi.`, "ok");
        await loadState();
        render();
      } catch (err) { toast(err.message, "err"); }
    });
    return;
  }
});

document.addEventListener("change", async e => {
  if (e.target.id === "cal-date") { calDate = e.target.value; return render(); }
  if (e.target.id === "cal-staff") { calFilterStaff = e.target.value; return render(); }

  if (e.target.classList.contains("tr-status-sel")) {
    try {
      await api(`/api/manage/treatments/${encodeURIComponent(e.target.dataset.id)}`, {
        method: "PATCH", body: { status: e.target.value }
      });
      toast("İşlem durumu güncellendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  }
});

document.addEventListener("input", e => {
  if (e.target.id === "pt-search") {
    patientSearch = e.target.value;
    render();
    const inp = document.getElementById("pt-search");
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
});

document.addEventListener("submit", async e => {
  if (e.target.id === "checkin-form") {
    e.preventDefault();
    const q = document.getElementById("checkin-q").value;
    if (!q.trim()) return;
    try {
      const res = await api("/api/manage/checkin", { method: "POST", body: { query: q } });
      toast(`${res.appointment.patientName} kabul edildi.`, "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  }

  if (e.target.id === "add-note-form") {
    e.preventDefault();
    const txt = document.getElementById("clinical-note-txt").value;
    if (!txt.trim()) return;
    try {
      await api(`/api/manage/patients/${encodeURIComponent(selectedPatientId)}/notes`, {
        method: "POST", body: { text: txt }
      });
      toast("Klinik not eklendi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  }

  if (e.target.id === "settings-form") {
    e.preventDefault();
    try {
      await api("/api/manage/settings", {
        method: "PUT",
        body: {
          name: document.getElementById("set-name").value,
          clinicType: document.getElementById("set-type").value,
          step: document.getElementById("set-step").value,
          tagline: document.getElementById("set-tagline").value,
          unitsCount: document.getElementById("set-units").value,
          phone: document.getElementById("set-phone").value,
          address: document.getElementById("set-addr").value,
          onlineBookingEnabled: document.getElementById("set-online").checked ? 1 : 0
        }
      });
      toast("Klinik ayarları kaydedildi.", "ok");
      await loadState();
      render();
    } catch (err) { toast(err.message, "err"); }
  }
});

async function boot() {
  const ok = await loadState();
  if (!ok) return;
  const h = window.location.hash.replace("#", "");
  setTab(TAB_TITLES[h] ? h : "takvim");
}

boot();
