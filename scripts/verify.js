"use strict";
/**
 * Runtime verify for @rafz/baileys — no network, no secrets.
 * - syntax check key entrypoints
 * - require CJS + basic export surface
 * - proto roundtrip samples
 * - core util smoke
 */
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const root = path.join(__dirname, "..");
let failed = 0;

function ok(msg) { console.log("[ok]", msg); }
function fail(msg) { console.error("[FAIL]", msg); failed++; }

// 1) syntax check important files
const checkList = [
  "lib/index.js",
  "lib/index.mjs",
  "Example/example-connect.js",
  "Example/example-bot.js",
  "Example/example-newsletter.js",
  "scripts/verify.js",
];
for (const f of checkList) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) { fail("missing " + f); continue; }
  try {
    execSync(`node --check "${p}"`, { stdio: "pipe" });
    ok("syntax " + f);
  } catch (e) {
    fail("syntax " + f + ": " + (e.stderr || e.message));
  }
}

// 2) require CJS
let B;
try {
  B = require(path.join(root, "lib"));
  ok("require('./lib') keys=" + Object.keys(B).length);
} catch (e) {
  fail("require lib: " + e.message);
  process.exit(1);
}

const must = ["makeWASocket", "proto", "DisconnectReason", "Browsers", "jidDecode", "jidNormalizedUser", "generateMessageID", "BufferJSON"];
for (const k of must) {
  if (B[k] == null) fail("missing export " + k);
  else ok("export " + k);
}

// 3) proto roundtrip
const samples = [
  { conversation: "verify" },
  { imageMessage: { mimetype: "image/jpeg", url: "https://example.com/a.jpg" } },
  { reactionMessage: { key: { remoteJid: "1@s.whatsapp.net", id: "ID", fromMe: false }, text: "👍" } },
];
let pr = 0;
for (const o of samples) {
  try {
    const m = B.proto.Message.fromObject(o);
    B.proto.Message.toObject(m);
    pr++;
  } catch (e) {
    fail("proto " + Object.keys(o)[0] + ": " + e.message);
  }
}
ok("proto roundtrip " + pr + "/" + samples.length);

// 4) jid util
try {
  const d = B.jidDecode("6281234567890@s.whatsapp.net");
  if (!d || !d.user) throw new Error("bad decode");
  ok("jidDecode");
} catch (e) {
  fail("jidDecode: " + e.message);
}

// 5) socket factory (no connect)
try {
  const silent = { level: "silent", child() { return this; }, info(){}, error(){}, warn(){}, debug(){}, trace(){}, fatal(){} };
  const sock = B.makeWASocket({
    auth: { creds: {}, keys: { get: async () => ({}), set: async () => {} } },
    printQRInTerminal: false,
    logger: silent,
  });
  if (!sock || !sock.ev) throw new Error("no sock/ev");
  ok("makeWASocket factory");
} catch (e) {
  fail("makeWASocket: " + e.message);
}

if (failed) {
  console.error("VERIFY FAILED:", failed);
  process.exit(1);
}
console.log("VERIFY PASS");
process.exit(0);
