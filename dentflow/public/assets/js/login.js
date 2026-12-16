"use strict";

import { api, esc, clinicSlugFromPath } from "./shared.js";

const slug = clinicSlugFromPath();
const form = document.getElementById("login-form");
const errBox = document.getElementById("login-err");

const DEMO_USERS = {
  dentaprime: [
    { label: "Başhekim (Dt. Kerem)", u: "dt.kerem", p: "demo1234" },
    { label: "Ortodonti (Dt. Zeynep)", u: "dt.zeynep", p: "hekim123" },
    { label: "Endodonti (Dt. Emre)", u: "dt.emre", p: "hekim123" },
    { label: "Asistan (Eda)", u: "asistan.eda", p: "hekim123" }
  ],
  "aesthetic-smile": [
    { label: "Kurucu (Dt. Selin)", u: "dt.selin", p: "demo1234" },
    { label: "Protez (Dt. Mert)", u: "dt.mert", p: "hekim123" }
  ]
};

async function init() {
  document.getElementById("portal-link").href = `/c/${slug}/randevu`;
  try {
    const info = await api(`/api/public/${encodeURIComponent(slug)}`);
    document.getElementById("nav-clinic-name").textContent = info.name;
    if (info.branding) {
      document.getElementById("login-title").textContent = info.branding.loginTitle || info.name;
      document.getElementById("login-sub").textContent = info.branding.loginSubtitle || "";
    }
  } catch {}

  const demos = DEMO_USERS[slug];
  if (demos) {
    const box = document.getElementById("demo-accounts");
    const btns = document.getElementById("demo-btns");
    box.classList.remove("hidden");
    btns.innerHTML = demos.map((d, i) => `
      <button type="button" class="btn btn-sm" data-idx="${i}">${esc(d.label)}</button>
    `).join("");
    btns.addEventListener("click", e => {
      const b = e.target.closest("button[data-idx]");
      if (!b) return;
      const item = demos[Number(b.dataset.idx)];
      document.getElementById("username").value = item.u;
      document.getElementById("password").value = item.p;
    });
  }
}

form.addEventListener("submit", async e => {
  e.preventDefault();
  errBox.classList.add("hidden");
  try {
    const res = await api("/api/auth/login", {
      method: "POST",
      body: {
        slug,
        username: document.getElementById("username").value,
        password: document.getElementById("password").value
      }
    });
    window.location.href = res.redirect;
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove("hidden");
  }
});

init();
