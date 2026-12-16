"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CFG_PATH = path.join(ROOT, "config.json");

function loadConfig() {
  const raw = JSON.parse(fs.readFileSync(CFG_PATH, "utf8"));
  if (process.env.PORT) raw.port = Number(process.env.PORT) || raw.port;
  return raw;
}

module.exports = { loadConfig };
