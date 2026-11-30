# FURINA-BAILEYS

Baileys versi Furina untuk bot WhatsApp berbasis multi-device: lebih stabil, lebih aman untuk sesi, dan mudah dikustomisasi.

Fork aktif dari [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) berbasis upstream `v7.0.0-rc14` (commit `7e7b075`). Lihat [DIFF-UPSTREAM.md](../DIFF-UPSTREAM.md) untuk ringkasan perbedaan dari upstream.

<p align="center">
  <a href="https://www.npmjs.com/package/@vanzzz/furina-baileys"><img alt="npm latest" src="https://img.shields.io/npm/v/@vanzzz/furina-baileys/latest.svg"></a>
  <a href="https://www.npmjs.com/package/@vanzzz/furina-baileys"><img alt="npm next" src="https://img.shields.io/npm/v/@vanzzz/furina-baileys/next.svg"></a>
  <a href="https://nodejs.org/"><img alt="Node.js >= 22.0.0" src="https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen.svg"></a>
  <a href="LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue.svg"></a>
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript" src="https://img.shields.io/badge/typescript-5.9-blue.svg"></a>
  <a href="package.json"><img alt="Dual CJS/ESM" src="https://img.shields.io/badge/module-dual%20CJS%2FESM-brightgreen.svg"></a>
</p>

<p align="center"><code>v1.8.0-furina-rc.2</code> · Upstream Base: <code>WhiskeySockets/Baileys v7.0.0-rc14</code> · <code>Node.js >= 22.0.0</code></p>

> [!CAUTION]
> Baileys v7 (`7.0.0-rc14`) memperkenalkan perubahan besar pada koneksi, `WAProto`, LID, dan Auth State. Baca [../docs/upgrade-notes.md](../docs/upgrade-notes.md) dan [migration guide upstream](https://whiskey.so/migrate-latest) sebelum naik versi.

## Release Tracks

- `1.8.0-furina-rc.2` — release candidate, dipublikasikan dengan tag `next`
- `1.7.0-furina` — rilis stabil terakhir, tersedia di `latest`

## Install

```bash
npm install @vanzzz/furina-baileys
```

```bash
yarn add @vanzzz/furina-baileys
```

```bash
pnpm add @vanzzz/furina-baileys
```

Kebutuhan runtime: `Node.js >= 22.0.0`. TypeScript 5+ opsional; library sudah dikompilasi.

## Core Features

- Socket Noise/protobuf langsung ke WhatsApp, tanpa browser atau Selenium
- Multi-device, LID/PN duality, device suffix, dan agent suffix
- Deteksi 97 tipe pesan, termasuk view-once, reaction, dan interactive response
- Button, carousel, `MessageBuilder`, dan AI Rich Message (`RichMessageBuilder`/`ORich`)
- Anti-ban: rate limiter, health guard, delivery tracking, quarantine 403, timing manusia
- Stabilitas koneksi: reconnect, backoff eksponensial, stealth mode
- Broadcast CRM, segmentasi customer, template spintax, dan kanal newsletter
- Identity resolver: mapping LID ↔ PN, pencarian @username, dan util link `wa.me`
- Multi-backend Auth Store: File, SQLite, MongoDB, Redis, PostgreSQL, dan NekoDB
- Crash-safe file auth state dengan atomic write, `creds.json.bak`, quarantine, dan session lock
- Privacy controls sebagai method instance socket, misalnya `sock.updateLastSeenPrivacy`, `sock.updateOnlinePrivacy`, `sock.updateReadReceiptsPrivacy`, dan `sock.fetchPrivacySettings`

Lihat [../docs/index.md](../docs/index.md) untuk dokumentasi lengkap.

## Quick Start (ESM)

```javascript
import { Browsers, makeWASocket, useMultiFileAuthState } from '@vanzzz/furina-baileys'

async function start(session, browser, options = {}) {
  const { state, saveCreds } = await useMultiFileAuthState(session)
  const sock = makeWASocket({ auth: state, browser, ...options })

  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('connection.update', ({ connection, qr, lastDisconnect }) => {
    if (qr) console.log('QR:', qr)
    if (connection === 'close') console.log('Terputus:', lastDisconnect?.error)
    if (connection === 'open') console.log('Terhubung:', sock.user?.name)
  })

  return sock
}

const sock = await start('session', Browsers.ubuntu('Chrome'))
```

## Crash-Safe Auth Store

```javascript
import { makeWASocket, useMultiFileAuthState, createSafeSaveCreds } from '@vanzzz/furina-baileys'

const { state, saveCreds } = await useMultiFileAuthState('./auth_info', {
  onCorruptKey: 'quarantine',
  lockSession: true,
  onRecovery: (event) => console.warn('auth recovery:', event.type, event.quarantinedTo)
})

const safeSaveCreds = createSafeSaveCreds(saveCreds, {
  onError: (error) => console.error('saveCreds failed:', error)
})

const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', safeSaveCreds)
```

Atomic writes menggunakan `.tmp`, `fsync`, `rename`, dan directory sync. `creds.json.bak` divalidasi sebelum dipakai, file corrupt dipindahkan ke `.corrupt-*`, dan `clear()` hanya menghapus file autentikasi. Lihat [../docs/auth-stores.md](../docs/auth-stores.md).

## Pure-JS PostgreSQL Auth Store

```bash
npm install pg
```

```javascript
import { makeWASocket, usePostgreSQLAuthState } from '@vanzzz/furina-baileys'

const { state, saveCreds, close } = await usePostgreSQLAuthState(
  { connectionString: process.env.DATABASE_URL },
  { lockSession: true }
)

const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)

await close()
```

Driver `pg` bersifat opsional dan pure JavaScript, sehingga tidak memerlukan kompilasi native. Adapter mendukung identifier quoting, `compareAndSet`, retry transien, dan advisory lock.

## Anti-Folch Protection

Library ini tidak memicu `newsletterFollow` otomatis atau tersembunyi. Untuk memblokir follow programatik dari plugin atau kode pihak ketiga, gunakan guard opt-in:

```javascript
const sock = makeWASocket({
  auth: state,
  guardNewsletterFollow: true,
  onBlockedNewsletterFollow: (jid) => console.warn('blocked newsletter follow:', jid)
})
```

Guard juga dapat berupa fungsi allowlist:

```javascript
const allowed = new Set(['123456789@newsletter'])

const sock = makeWASocket({
  auth: state,
  guardNewsletterFollow: async (jid) => allowed.has(jid)
})
```

## CommonJS (require)

```javascript
const { makeWASocket, useMultiFileAuthState } = require('@vanzzz/furina-baileys')

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('session')
  const sock = makeWASocket({ auth: state })

  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'close') console.log('terputus:', lastDisconnect?.error)
    if (connection === 'open') console.log('terhubung:', sock.user?.name)
  })

  await sock.sendMessage('628xxxxxxxxxx@s.whatsapp.net', { text: 'Halo dari Furina!' })
}

start()
```

## Documentation

| Topik | Isi |
|---|---|
| [Getting Started](../docs/getting-started.md) | Koneksi dasar, pairing device, quick start |
| [Antiban](../docs/antiban.md) | Anti-ban, rate limiter, health monitor |
| [Stability](../docs/stability.md) | Reconnect, backoff, stealth mode |
| [Broadcast CRM](../docs/broadcast-crm.md) | Segmentasi, template, kanal newsletter |
| [Message Builder](../docs/message-builder.md) | Button, carousel, MessageBuilder |
| [AI Rich Message](../docs/ai-rich-message.md) | Teks kaya, code, tabel, embedded screens |
| [Auth Stores](../docs/auth-stores.md) | File, SQLite, MongoDB, Redis, PostgreSQL, NekoDB |
| [Resolver](../docs/resolver.md) | LID ↔ PN, USync, link utils |
| [Message Detection](../docs/message-detection.md) | 97 tipe pesan |
| [Troubleshooting](../docs/troubleshooting.md) | Masalah umum dan solusi |
| [API Reference](../docs/api-reference.md) | Daftar API publik |
| [Upgrade Notes](../docs/upgrade-notes.md) | Batas kompatibilitas dan perubahan branch |
| [DIFF-UPSTREAM.md](../DIFF-UPSTREAM.md) | Perbedaan dari upstream Baileys |

Mulai dari [../docs/index.md](../docs/index.md).

## Community & Support

Mengikuti channel atau memberi dukungan bersifat sepenuhnya opsional.

- Official WhatsApp Channel: https://whatsapp.com/channel/0029VbDSKZTJ93wMmFEmGH0s
- Saweria: https://saweria.co/Avandy
- Trakteer: https://trakteer.id/Avandy_X_Furina

Channel ini murni informasi. Library tidak membuat prompt CLI, tidak mencetak apa pun ke console saat bot menyala, dan tidak melakukan API call apa pun terkait channel.

## License

Apache License 2.0 dengan kewajiban atribusi.

```markdown
Built with [Furina-Baileys](https://github.com/reivalavandy06-oss/furina-baileys)
Based on [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys)
Modifications by Avandy
```

> Fork wajib mempertahankan atribusi. Penyalahgunaan (spam, scam, blast tanpa izin) adalah tanggung jawab pengguna, bukan developer.
