"use strict";
/**
 * Call helpers — thin facade over existing socket call offer/reject paths.
 * Full media (DTLS/SCTP/SRTP) engine is not bundled in this distribution.
 */
function makeCallSocket(sock) {
  return {
    /** place an outgoing call offer (audio/video flag) */
    offerCall: typeof sock.offerCall === "function" ? sock.offerCall.bind(sock) : async () => {
      throw new Error("offerCall not available on this socket build");
    },
    /** reject an incoming call by id if underlying handler exists */
    rejectCall: typeof sock.rejectCall === "function" ? sock.rejectCall.bind(sock) : async () => {
      throw new Error("rejectCall not available on this socket build");
    },
  };
}

module.exports = { makeCallSocket };
