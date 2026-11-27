# Rafz Baileys — MENTOK (anti-error)

## Auth (lengkap)
- useMultiFileAuthState
- useSingleFileAuthState
- useSQLiteAuthState (optional better-sqlite3)
- useMongoAuthState (optional mongodb collection)
- createMultiAuthManager
- exportSession / importSession

## Unik vs Baileys org
- scheduler · antiDelete (upsert + revoke) · broadcast · commands router
- rvo · mentionAll · sendMiniApp · sendAI · sendSpoiler · sendGroupStatus
- safeSend (retry) · withTimeout · presencePulse · health · jidTools · reactionGuard
- A2UI · vcard · sendContact
- antiban toolkit · withAutoReconnect · auto WA Web version
- WASM optional · voip-rekey · username check

## Messaging parity
buttons · template · list · nativeFlow · carousel · album · sticker pack
poll · pollResult · event · product · order · payment · shop · newsletter (no malware)
LID · groups · community · labels · business · call offer/reject

## Anti-error logic
- safeSend retries (skip 401/403)
- withAutoReconnect (skip loggedOut)
- native-bridge soft load (no crash tanpa WASM)
- sqlite/mongo soft optional peers
- helpers try/catch wrap biar sock tetap hidup

Mentok di lapisan pure-JS + optional peer. Full VoIP media stream engine & wajib-rust tidak dipaksa (bisa error install).

---

# Merged: `@dnuzi/baileys@0.1.4` (DanuZz)

Seluruh isi `@dnuzi/baileys@0.1.4` sekarang ikut di dalam package ini
(`dnuzi/` + `lib/dnuzi.js`), jadi **425 export** dnuzi bisa dipakai tanpa
install package lain. Zero dependency: protobuf, curve25519, Long, zip,
sqlite helper, sampai DTLS/SCTP/SRTP/RTP semuanya vendored.

Cara pakai dari CommonJS:

```js
const { loadDnuzi } = require("@rafz/baileys/lib/dnuzi")
const dnuzi = await loadDnuzi()
dnuzi.makeWASocket({ /* ... */ })
```

Dari ESM:

```js
import * as dnuzi from "@rafz/baileys/dnuzi"
```

## Fitur tambahan yang sekarang ada di paket ini

### 📞 Calls & VoIP (full engine — ini yang sebelumnya cuma offer/reject)
- `WaCallManager` · `WaCallMediaSession` · `WaVoipCoordinator` · `WaManualRelay`
- signaling (offer/accept/reject/terminate, screen-share), multi-call, call state
- DTLS 1.2 + SCTP + data channel + STUN relay (`dnuzi/src/voip/relay/*`)
- SRTP/RTCP/RTP, audio engine (MLow/Opus + ffmpeg), video engine (H.264)
- `CALL_AUDIO_PREFIX` · `CALL_VIDEO_PREFIX` · `getCallStatusFromNode`
- `makeScheduledCallCreationMessage` · `makeScheduledCallEditMessage`
- In-call controls, playlist/media share, incoming-call events

### ⚡ Performance & latency tuning
- `applyPerformanceMode` · `getPerformanceModeDefaults` · `PERFORMANCE_MODE_DEFAULTS`
- mode `fast` / `balanced` / `stable`, request coalescer, deduplicator
- `MessageDeduplicator` · `MessageRetryManager` · `RequestCoalescer`
- `MAX_SYNC_ATTEMPTS` · `DEFAULT_CACHE_TTLS` · `DEFAULT_CLEANUP_THRESHOLD`

### 🗄️ Session storage
- `useKeyvAuthState` + `hasKeyvAuth` (per-type routing ke Keyv adapter)
- `useSqliteAuthState` (built-in sql helper, tanpa better-sqlite3 wajib)
- `useMongoAuthState` / `useMongoDBAuthState` / `useMongoDbAuthState`
- `useMultiFileAuthState` · `useSingleFileAuthState`

### 🎛️ Modern / interactive messages
- `A2UI` · `AIRich` · `AIRichBuilder` · `aiRichFromObject` · `attachAIRich`
- `tokenizeAIRichCode` · `aiRichBuilderFromSpec` · `CodeHighlightType`
- `Album` · `VerticalAlbum` · `GridImage` · `VideoGrid` · `Carousel` · `Button`
- `handleNativeFlow` · `resolveNativeFlowButtons` · `prepareModernMessageContent`
- `makeCommentMessage` · `makeQuestionMessage` · `makeQuestionReplyMessage`
- `makePollAddOptionMessage` · `makeEventInviteMessage` · `handlePollResult`
- status/stories: audience metadata, mention, add-yours, sticker interaction

### 🛍️ Commerce
- `Order` · `Payment` · `parseProductNode` · `parseCatalogNode`
- `parseCollectionsNode` · `parseOrderDetailsNode` · `toProductNode`
- `uploadingNecessaryImagesOfProduct`

### 🔒 Privacy / moderation
- `checkStatusWA` (cek nomor tanpa kirim pesan)
- `buildSpamReportIq` · `buildSpamReportMessageNodes` · `resolveReportJid`
- `REPORT_REASON_CODES` · `SPAM_FLOWS` · `getBanDetails` · `resolveReportContext`
- `PSA_WID` · `ACCOUNT_RESTRICTED_TEXT`

### 🧰 Utility & protocol
- `generateCsToken` · `shouldSendCsToken` · `buildTcTokenFromJid` · `readTcTokenIndex`
- `uploadWithNodeHttp` · `downloadExternalBlob` · `downloadExternalPatch`
- `getAudioDuration` · `getAudioWaveform` · `generateThumbnail`
- `MessageDeduplicator` · `buildPlugins` · `buildAutoBuilders`
- `CHAT_THEMES` · `DICT_VERSION` · `ALL_WA_PATCH_NAMES`

## Catatan kompatibilitas
- dnuzi subtree itu **ESM** dan membawa `WAProto` sendiri (`dnuzi/WAProto`),
  jadi tidak bentrok dengan `WAProto` punya rafz (32 MB).
- Akses lewat `require("@rafz/baileys/lib/dnuzi")` → `await loadDnuzi()`.
- Semua fitur pure-JS (builder, proto, binary, auth, spam report, perf mode)
  sudah dites offline di `test/dnuzi.test.js` — 9 test, semua pass.
- Fitur yang butuh jaringan/akun WA asli (call, send message, status check)
  belum diuji live dari repo ini.
