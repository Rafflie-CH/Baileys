// Simple echo + reaction guard style bot skeleton
const { makeWASocket, useMultiFileAuthState, Browsers } = require("../lib");
const pino = require("pino");

async function main() {
  const { state, saveCreds } = await useMultiFileAuthState("./auth_bot");
  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: true,
    logger: pino({ level: "warn" }),
    browser: Browsers.macOS("Desktop"),
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const m of messages) {
      if (m.key.fromMe) continue;
      const text = m.message?.conversation || m.message?.extendedTextMessage?.text;
      if (!text) continue;
      if (text === "ping") {
        await sock.sendMessage(m.key.remoteJid, { text: "pong" }, { quoted: m });
      }
    }
  });
}
main().catch(console.error);
