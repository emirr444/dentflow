"use strict";

export function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function api(url, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (opts.method && opts.method.toUpperCase() !== "GET") {
    headers["x-requested-with"] = "dentaflow";
  }
  if (opts.body && !(opts.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(url, {
    method: opts.method || "GET",
    headers,
    body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body,
    credentials: "same-origin"
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `İstek başarısız (${res.status})`);
  }
  return data;
}

export function toast(msg, type = "info") {
  let stack = document.getElementById("toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.id = "toast-stack";
    stack.className = "toast-stack";
    document.body.appendChild(stack);
  }
  const el = document.createElement("div");
  el.className = `toast ${type === "ok" ? "ok" : type === "err" ? "err" : ""}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

export function formatMoney(n) {
  const v = Number(n || 0);
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 }).format(v);
}

export function formatPhone(raw) {
  const d = String(raw || "").replace(/\D/g, "").replace(/^90/, "").replace(/^0/, "");
  if (d.length !== 10) return raw || "";
  return `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8, 10)}`;
}

export function minToTime(min) {
  const m = Math.max(0, Math.min(1439, Number(min) || 0));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function formatDateTr(iso) {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-");
  const months = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
  return `${Number(d)} ${months[Number(m) - 1] || m} ${y}`;
}

export function openModal({ title, bodyHtml, footHtml = "" }) {
  closeModal();
  const bd = document.createElement("div");
  bd.className = "modal-backdrop";
  bd.id = "active-modal";
  bd.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="btn btn-ghost btn-sm" id="modal-close-x">✕</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ""}
    </div>
  `;
  bd.addEventListener("click", e => {
    if (e.target === bd || e.target.id === "modal-close-x") closeModal();
  });
  document.body.appendChild(bd);
  return bd;
}

export function closeModal() {
  const ex = document.getElementById("active-modal");
  if (ex) ex.remove();
}

export function clinicSlugFromPath() {
  const m = /^\/c\/([^/]+)/.exec(window.location.pathname);
  return m ? decodeURIComponent(m[1]) : "dentaprime";
}
