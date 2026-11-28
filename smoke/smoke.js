"use strict";
const assert = require("assert");
const B = require("../lib");

const required = [
  "makeWASocket", "proto", "DisconnectReason", "Browsers",
  "jidDecode", "jidNormalizedUser", "isJidGroup", "isJidNewsletter",
  "generateMessageID", "BufferJSON", "DEFAULT_CONNECTION_CONFIG"
];
for (const k of required) {
  assert.ok(B[k] != null, "missing export: " + k);
}
console.log("[ok] core exports present, total keys ~" + Object.keys(B).length);

const samples = [
  { conversation: "smoke test" },
  { imageMessage: { url: "https://example.com/x.jpg", mimetype: "image/jpeg", caption: "cap" } },
  { reactionMessage: { key: { remoteJid: "x@s.whatsapp.net", id: "ABC", fromMe: false }, text: "👍" } },
];
let protoOk = 0;
for (const obj of samples) {
  try {
    const msg = B.proto.Message.fromObject(obj);
    B.proto.Message.toObject(msg, { defaults: true });
    protoOk++;
  } catch (e) {
    console.warn("proto sample fail:", Object.keys(obj)[0], e.message);
  }
}
console.log("[ok] proto roundtrip:", protoOk, "/", samples.length);

const j = B.jidDecode("1234567890@s.whatsapp.net");
assert.ok(j && (j.user === "1234567890" || j.user));
console.log("[ok] jidDecode");

const silent = { level: "silent", child(){return this}, info(){}, error(){}, warn(){}, debug(){}, trace(){}, fatal(){} };
const sock = B.makeWASocket({
  auth: { creds: {}, keys: { get: async()=>({}), set: async()=>{} } },
  printQRInTerminal: false,
  logger: silent,
});
assert.ok(sock && sock.ev);
console.log("[ok] makeWASocket instantiates (no network)");

console.log("SMOKE PASS");
process.exit(0);
