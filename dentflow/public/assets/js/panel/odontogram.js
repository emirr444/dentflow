"use strict";

import { esc } from "../shared.js";

export const TOOTH_STATUSES = [
  { id: "healthy", label: "Sağlıklı", color: "#94a3b8" },
  { id: "caries", label: "Çürük", color: "#ef4444" },
  { id: "filling", label: "Dolgu", color: "#3b82f6" },
  { id: "root_canal", label: "Kanal Tedavisi", color: "#f59e0b" },
  { id: "crown", label: "Kuron / Zirkonyum", color: "#8b5cf6" },
  { id: "implant", label: "İmplant", color: "#0d9488" },
  { id: "bridge", label: "Köprü", color: "#6366f1" },
  { id: "missing", label: "Çekilmiş / Eksik", color: "#cbd5e1" }
];

const UR = ["18", "17", "16", "15", "14", "13", "12", "11"];
const UL = ["21", "22", "23", "24", "25", "26", "27", "28"];
const LR = ["48", "47", "46", "45", "44", "43", "42", "41"];
const LL = ["31", "32", "33", "34", "35", "36", "37", "38"];

function renderToothBtn(num, odontogram, selectedTooth) {
  const rec = (odontogram && odontogram[num]) || { status: "healthy", note: "" };
  const sel = selectedTooth === num ? "selected" : "";
  const title = rec.note ? `${num}: ${rec.note}` : `Diş #${num}`;
  return `
    <button type="button" class="tooth-btn ${sel}" data-tooth="${num}" data-status="${esc(rec.status)}" title="${esc(title)}">
      <span class="tooth-num">${num}</span>
      <span class="tooth-icon"></span>
    </button>
  `;
}

export function renderOdontogram(odontogram = {}, selectedTooth = null) {
  const legend = TOOTH_STATUSES.map(s => `
    <span class="legend-dot"><i style="background:${s.color}"></i>${esc(s.label)}</span>
  `).join("");

  return `
    <div class="odontogram-wrap">
      <div class="arch-row">
        <div class="arch-quad">${UR.map(n => renderToothBtn(n, odontogram, selectedTooth)).join("")}</div>
        <div class="arch-divider"></div>
        <div class="arch-quad">${UL.map(n => renderToothBtn(n, odontogram, selectedTooth)).join("")}</div>
      </div>
      <div class="arch-midline"><span>Üst Çene / Alt Çene (FDI)</span></div>
      <div class="arch-row">
        <div class="arch-quad">${LR.map(n => renderToothBtn(n, odontogram, selectedTooth)).join("")}</div>
        <div class="arch-divider"></div>
        <div class="arch-quad">${LL.map(n => renderToothBtn(n, odontogram, selectedTooth)).join("")}</div>
      </div>
      <div class="tooth-legend">${legend}</div>
    </div>
  `;
}
