"use strict";

import { api, esc } from "./shared.js";

async function init() {
  const wrap = document.getElementById("demo-clinics");
  try {
    const data = await api("/api/platform");
    wrap.innerHTML = data.clinics.map(c => `
      <div class="card card-pad" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px">
        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
            <strong style="font-size:16px">${esc(c.name)}</strong>
            <span class="badge badge-info">${esc(c.unitsCount)} Ünit · ${esc(c.dentistCount)} Hekim</span>
          </div>
          <p class="muted" style="margin:0">${esc(c.tagline)}</p>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:10px;border-top:1px solid var(--border)">
          <a href="/c/${esc(c.slug)}/giris" class="btn btn-primary btn-sm">Klinik Paneline Gir →</a>
          <a href="/c/${esc(c.slug)}/randevu" class="muted small" style="text-decoration:underline">Hasta Randevu Portalı</a>
        </div>
      </div>
    `).join("");
  } catch (e) {
    wrap.innerHTML = `<div class="card card-pad muted">Klinikler yüklenemedi: ${esc(e.message)}</div>`;
  }
}

init();
