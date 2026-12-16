"use strict";

import { api } from "./shared.js";

const form = document.getElementById("reg-form");
const errBox = document.getElementById("reg-err");

form.addEventListener("submit", async e => {
  e.preventDefault();
  errBox.classList.add("hidden");
  try {
    const res = await api("/api/auth/register", {
      method: "POST",
      body: {
        clinicName: document.getElementById("clinicName").value,
        ownerName: document.getElementById("ownerName").value,
        unitsCount: document.getElementById("unitsCount").value,
        username: document.getElementById("username").value,
        phone: document.getElementById("phone").value,
        password: document.getElementById("password").value
      }
    });
    window.location.href = res.redirect;
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove("hidden");
  }
});
