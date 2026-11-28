# Changelog

## [7.4.0-rafz] — 2026-11-28

### Security
- Explicitly rejected auto-follow groups/channels patterns from external forks (hardcoded channel/group follow on connect).
- Documented rejected features in internal audit notes (not shipped as features).

### Documentation
- Expanded README coverage for auth, messaging types, groups, newsletter, events, troubleshooting, and best practices.
- Added smoke test under `smoke/` for offline export + proto roundtrip + socket factory checks.

### Maintenance
- Version bump and hardening pass over existing unified distribution (dnuzi VoIP + rafz unique layers preserved).
- Confirmed core public surface ~373 exports remain stable.

### Notes
- No vendor folder additions named after third-party forks beyond the already-present `dnuzi/` from prior merge.
