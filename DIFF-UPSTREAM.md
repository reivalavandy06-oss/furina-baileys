# DIFF-UPSTREAM.md

`@vanzzz/furina-baileys` is a production-focused fork of
`@whiskeysockets/baileys@7.0.0-rc.14`. It keeps the upstream WhatsApp Web
protocol implementation and adds reliability, storage, messaging, and safety
layers that are useful for long-running bots and services.

This document is a high-level map of the fork's additions. It is not an
exhaustive file diff; use `git diff upstream/master...HEAD` for line-level
changes.

## Crash-Safe Multi-Backend Auth Stores

The fork replaces the simple multi-file auth state with a crash-aware `AuthStore`
contract and several backends:

- File backend: atomic writes (`.tmp` + `fsync` + `rename`), validated rotating
  `creds.json.bak`, automatic restore from backup, forensic `.corrupt-*` copies,
  `onCorruptKey: 'throw' | 'quarantine'`, `onRecovery`, `fsyncKeys`,
  reference-counted per-file locks, bounded quarantine retention
  (`maxQuarantineFiles`, default 20), and cross-process `lockSession`.
- SQLite backend: WAL mode plus `PRAGMA synchronous = FULL`.
- Pure-JavaScript PostgreSQL backend (`pg`): safe identifier quoting, atomic
  `compareAndSet`, transient retry with exponential backoff, owned/borrowed
  connection lifecycle, and advisory session locks.
- MongoDB, Redis, and NekoDB adapters with the same `AuthStore` contract.
- `createSafeSaveCreds(saveCreds, options?)` with coalesced retry/backoff.
- `exportAuthState`, `importAuthState`, and `migrateAuthState` for backup and
  cross-backend migration.
- Borrowed versus owned resource ownership is preserved; user-owned clients and
  pools are never closed unexpectedly.

See [docs/auth-stores.md](docs/auth-stores.md).

## Connection Stability and Anti-Ban Layer

- Reconnect and stability monitoring through `StabilityManager`.
- Rate limiting, health monitoring, delivery tracking, and quarantine handling.
- Humanized timing helpers such as jitter, send windows, and profiles.
- Anti-spam filtering and CRM broadcast helpers.

See [docs/stability.md](docs/stability.md), [docs/antiban.md](docs/antiban.md), and
[docs/broadcast-crm.md](docs/broadcast-crm.md).

## Modern Protocol and Messaging Helpers

- Bidirectional `LID <-> PN` resolution through the Furina resolver.
- Interactive buttons, carousels, and message builders.
- AI Rich Messages, including code blocks, tables, embedded screens, albums,
  and markdown DSL helpers.
- CRM broadcast helpers and newsletter utilities.
- Detection helpers for 97 WhatsApp message types.

See [docs/resolver.md](docs/resolver.md), [docs/message-builder.md](docs/message-builder.md),
[docs/ai-rich-message.md](docs/ai-rich-message.md), and
[docs/message-detection.md](docs/message-detection.md).

## Anti-Folch Transparency and Opt-In Guard

`@vanzzz/furina-baileys` does not trigger hidden or automatic
`newsletterFollow` calls. Programmatic follows remain explicit caller actions.

For applications that want to block unauthorized follows from plugins or
third-party code, `SocketConfig` provides:

- `guardNewsletterFollow?: boolean | ((jid: string) => boolean | Promise<boolean>)`
- `onBlockedNewsletterFollow?: (jid: string) => void`

When enabled, `sock.newsletterFollow(jid)` is blocked before the network request
and reports the blocked JID through the callback. The guard defaults to `false`
for backward compatibility.

## Security Hardening

- `extractVideoThumb` uses `child_process.execFile` with an argument array and
  validates `path`, `destPath`, `time`, and `size.width`.
- Optional database drivers are loaded lazily.
- Authentication corruption is never silently replaced with fresh credentials.

See [SECURITY.md](SECURITY.md) and [docs/auth-stores.md](docs/auth-stores.md).

## Documentation

- [docs/index.md](docs/index.md)
- [docs/auth-stores.md](docs/auth-stores.md)
- [docs/upgrade-notes.md](docs/upgrade-notes.md)
