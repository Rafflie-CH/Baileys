# Changelog

All notable changes to this project are documented in this file.

## [7.5.0-rafz] — 2026-11-29

### Changed
- Unified packaging and hygiene pass.
- Removed internal vendor subtrees and non-runtime artifacts from published tree.
- Neutral branding (Rafz / RafzBotz).
- Added `scripts/verify.js` and self-contained CI workflow.
- Expanded documentation and examples.

### Security
- No automatic follow / mass-join behaviour ships in this distribution.

### Notes
- Public surface remains the full multi-device WhatsApp Web API surface (socket, messages, groups, newsletter, media, store, utils).

### Added
- makeCallSocket facade and generateCallId helper (signaling).
