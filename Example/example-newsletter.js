// Newsletter helpers skeleton (follow/create only after you understand rate limits)
const { makeWASocket, useMultiFileAuthState } = require("../lib");
const pino = require("pino");

async function main() {
  const { state, saveCreds } = await useMultiFileAuthState("./auth_nl");
  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: true,
    logger: pino({ level: "silent" }),
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", async (u) => {
    if (u.connection === "open") {
      console.log("connected — call newsletter methods only with explicit user intent");
      // e.g. await sock.newsletterMetadata("invite", "CODE")
    }
  });
}
main().catch(console.error);
