"use strict"

/**
 * Integration tests for the vendored `@dnuzi/baileys@0.1.4` subtree.
 *
 * These run offline: nothing here opens a WhatsApp connection. They prove the
 * merged subsystem loads and that its pure-JS surface behaves.
 */

const test = require("node:test")
const assert = require("node:assert/strict")

const { loadDnuzi, isDnuziLoaded } = require("../lib/dnuzi")

test("vendored @dnuzi/baileys loads through the CommonJS bridge", async () => {
	const dnuzi = await loadDnuzi()
	assert.ok(isDnuziLoaded())
	assert.equal(typeof dnuzi, "object")
	const keys = Object.keys(dnuzi)
	assert.ok(keys.length >= 400, `expected >=400 exports, got ${keys.length}`)
})

test("every dnuzi feature group is exported", async () => {
	const d = await loadDnuzi()

	const required = [
		// socket / core
		"makeWASocket",
		"DEFAULT_CONNECTION_CONFIG",
		"DisconnectReason",
		"Browsers",
		"proto",
		"WAProto",
		// auth
		"useMultiFileAuthState",
		"useSingleFileAuthState",
		"useSqliteAuthState",
		"useMongoAuthState",
		"useKeyvAuthState",
		"hasKeyvAuth",
		"initAuthCreds",
		// messaging
		"generateWAMessage",
		"generateWAMessageFromContent",
		"generateWAMessageContent",
		"prepareWAMessageMedia",
		"downloadContentFromMessage",
		"normalizeMessageContent",
		"getContentType",
		// interactive / rich
		"A2UI",
		"AIRich",
		"AIRichBuilder",
		"aiRichFromObject",
		"attachAIRich",
		"tokenizeAIRichCode",
		"Album",
		"Carousel",
		"Poll",
		"Button",
		"Interactive",
		"encodeNewsletterMessage",
		// calls / voip
		"CALL_AUDIO_PREFIX",
		"CALL_VIDEO_PREFIX",
		"getCallStatusFromNode",
		"makeScheduledCallCreationMessage",
		"makeScheduledCallEditMessage",
		// privacy / moderation
		"checkStatusWA",
		"buildSpamReportIq",
		"REPORT_REASON_CODES",
		"getBanDetails",
		"resolveReportJid",
		// misc dnuzi extras
		"applyPerformanceMode",
		"getPerformanceModeDefaults",
		"PERFORMANCE_MODE_DEFAULTS",
		"CHAT_THEMES",
		"generateCsToken",
		"uploadWithNodeHttp",
		"MessageDeduplicator",
		"MessageRetryManager",
	]

	const missing = required.filter((k) => !(k in d))
	assert.deepEqual(missing, [], `missing exports: ${missing.join(", ")}`)
})

test("binary node encode/decode round-trip", async () => {
	const d = await loadDnuzi()
	const node = {
		tag: "iq",
		attrs: { id: "1234", type: "get", xmlns: "w:p" },
		content: [{ tag: "ping", attrs: {} }],
	}
	const encoded = d.encodeBinaryNode(node)
	assert.ok(Buffer.isBuffer(encoded))
	const decoded = await d.decodeBinaryNode(encoded)
	assert.equal(decoded.tag, "iq")
	assert.equal(decoded.attrs.id, "1234")
	assert.equal(decoded.attrs.xmlns, "w:p")
})

test("protobuf message round-trip through the bundled WAProto", async () => {
	const d = await loadDnuzi()
	const buf = d.WAProto.Message.encode(
		d.WAProto.Message.create({ conversation: "halo rafz" })
	).finish()
	const back = d.WAProto.Message.decode(buf)
	assert.equal(back.conversation, "halo rafz")
})

test("jid helpers normalise and classify", async () => {
	const d = await loadDnuzi()
	assert.equal(d.jidDecode("6281234@s.whatsapp.net").user, "6281234")
	assert.equal(d.jidEncode("6281234", "s.whatsapp.net"), "6281234@s.whatsapp.net")
	assert.equal(d.isJidGroup("123-456@g.us"), true)
	assert.equal(d.isJidGroup("6281234@s.whatsapp.net"), false)
	assert.equal(d.isJidNewsletter("120363000000000000@newsletter"), true)
	assert.equal(d.areJidsSameUser("1@s.whatsapp.net", "1@c.us"), true)
})

test("crypto + id helpers behave", async () => {
	const d = await loadDnuzi()
	const digest = d.sha256(Buffer.from("abc"))
	assert.equal(digest.length, 32)
	const hmac = d.hmacSign(Buffer.from("data"), Buffer.from("key"))
	assert.ok(Buffer.isBuffer(hmac) || hmac instanceof Uint8Array)
	assert.ok(d.generateMessageID().length > 10)
	assert.equal(typeof d.unixTimestampSeconds(), "number")
})

test("performance mode merges into the connection config", async () => {
	const d = await loadDnuzi()
	assert.equal(typeof d.applyPerformanceMode, "function")
	const defaults = d.getPerformanceModeDefaults()
	assert.equal(typeof defaults, "object")

	const config = d.applyPerformanceMode({ performanceMode: "fast" })
	assert.equal(typeof config, "object")
})

test("auth credentials have the expected shape", async () => {
	const d = await loadDnuzi()
	const creds = d.initAuthCreds()
	assert.ok(creds.noiseKey)
	assert.ok(creds.signedIdentityKey)
	assert.ok(creds.pairingEphemeralKeyPair)
	assert.equal(typeof creds.registrationId, "number")
})

test("spam-report utilities are pure and usable offline", async () => {
	const d = await loadDnuzi()
	assert.ok(Array.isArray(d.REPORT_REASON_CODES) || typeof d.REPORT_REASON_CODES === "object")

	const text = d.extractMessageText({ message: { conversation: "hello" } })
	assert.equal(text, "hello")

	// requires at least one message carrying a reporting_tag
	assert.throws(() => d.buildSpamReportIq("6281234@s.whatsapp.net", []))

	const iq = d.buildSpamReportIq("6281234@s.whatsapp.net", [
		{
			stanzaId: "ABCD1234",
			reportingTag: Buffer.from("tag"),
			text: "spam",
			fromJid: "6289999@s.whatsapp.net",
		},
	])
	assert.equal(iq.tag, "iq")
	assert.equal(iq.attrs.xmlns, "spam")
	assert.equal(iq.content[0].attrs.jid, "6281234@s.whatsapp.net")
})
