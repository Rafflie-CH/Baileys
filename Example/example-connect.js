// Minimal connect (QR). Run: node Example/example-connect.js
const { makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers } = require("../lib");
const pino = require("pino");

async function main() {
  const { state, saveCreds } = await useMultiFileAuthState("./auth_info_baileys");
  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: true,
    logger: pino({ level: "silent" }),
    browser: Browsers.ubuntu("Chrome"),
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) console.log("scan QR");
    if (connection === "open") console.log("connected");
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log("closed", code, code !== DisconnectReason.loggedOut ? "reconnect yourself" : "logged out");
    }
  });
}
main().catch(console.error);
