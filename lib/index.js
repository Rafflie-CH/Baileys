"use strict"

const __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k

    let desc = Object.getOwnPropertyDescriptor(m, k)

    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = {
          enumerable: true, 
          get: function() { 
              return m[k] 
          }
       }
    }

    Object.defineProperty(o, k2, desc) 

    }) : (function(o, m, k, k2) {
        if (k2 === undefined) k2 = k
        o[k2] = m[k]
    }
))

const __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) {
        if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) {
            __createBinding(exports, m, p)
       }
   }
}

Object.defineProperty(exports, "__esModule", { 
    value: true 
})

exports.proto = 
exports.makeWASocket = null

const { proto } = require("../WAProto")

Object.defineProperty(exports, "proto", {
    enumerable: true, 
    get: function () { 
        return proto
    } 
})

const { default: socket } = require("./Socket")

exports.makeWASocket = socket

__exportStar(require("../WAProto"), exports)
__exportStar(require("./Utils"), exports)
__exportStar(require("./Types"), exports)
__exportStar(require("./Store"), exports)
__exportStar(require("./Defaults"), exports)
__exportStar(require("./WABinary"), exports)
__exportStar(require("./WAM"), exports)
__exportStar(require("./WAUSync"), exports) 

exports.default = socket
try { Object.assign(exports, require("./antiban")) } catch (_) {}

// Parity soft-exports (exist in tree / helpers)
try { const m = require("./Utils/messages-media"); if (m.getMediaHost) exports.getMediaHost = m.getMediaHost; if (m.setMediaHost) exports.setMediaHost = m.setMediaHost; if (m.DEF_MEDIA_HOST) exports.DEF_MEDIA_HOST = m.DEF_MEDIA_HOST } catch (_) {}
try { const n = require("./Socket/newsletter"); if (n.QueryIds) exports.QueryIds = n.QueryIds } catch (_) {}
try { const c = require("./Socket/chats"); if (c.MAX_SYNC_ATTEMPTS) exports.MAX_SYNC_ATTEMPTS = c.MAX_SYNC_ATTEMPTS } catch (_) {}

// Call facade (signaling helpers; full media engine not bundled)
try {
  const callMod = require("./Socket/call");
  if (callMod.makeCallSocket) exports.makeCallSocket = callMod.makeCallSocket;
} catch (_) {}
try { const cid = require("./Utils/call-id"); if (cid.generateCallId) exports.generateCallId = cid.generateCallId; } catch (_) {}
try { Object.assign(exports, require("./Utils/safe-json")); } catch (_) {}
try { Object.assign(exports, require("./Utils/delay")); } catch (_) {}
