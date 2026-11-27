# Vendored `@dnuzi/baileys` v0.1.4

This folder is an **unmodified copy** of `@dnuzi/baileys@0.1.4` (DanuZz),
merged into `@rafz/baileys` so every one of its features ships in this package.

- The upstream code is ESM and has **zero runtime dependencies** (protobuf,
  curve25519, Long, zip, sqlite helper, DTLS/SCTP/SRTP/RTP are all vendored in
  `src/foundation` and `src/voip`).
- It keeps its own `package.json` with `"type": "module"` so Node treats the
  subtree as ESM even though `@rafz/baileys` itself is CommonJS.
- It bundles its own `WAProto` (upstream import path `../../WAProto/index.js`),
  so the two protobuf trees never collide.

## How to use it from the CommonJS side

```js
const { loadDnuzi } = require('@rafz/baileys/lib/dnuzi')

const dnuzi = await loadDnuzi()          // ESM namespace, 425 exports
const sock  = dnuzi.makeWASocket({ ... }) // dnuzi's own socket implementation
```

Or directly, from ESM:

```js
import * as dnuzi from '@rafz/baileys/dnuzi'
```

Upstream credit and the original documentation live in `UPSTREAM-README.md`.
