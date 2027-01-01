<p align="center"><img src="Media/furina-thumb.jpg" alt="Furina Baileys" width="400" /></p>

# 💍 FURINA-BAILEYS

Baileys versi Furina untuk membuat bot WhatsApp dengan lebih banyak fitur, lebih stabil, dan mudah dikustomisasi.

Fork aktif dari [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) berbasis upstream **`v7.0.0-rc14`** (commit `7e7b075`) dengan lapisan produksi: multi-backend Auth Store, broadcast CRM anti-ban, tracking delivery, AI Rich Message, dan dukungan WhatsApp Business companion. Lihat [DIFF-UPSTREAM.md](DIFF-UPSTREAM.md) untuk ringkasan perbedaan dari upstream.

<p align="center">
  <a href="https://www.npmjs.com/package/@vanzzz/furina-baileys"><img alt="npm latest" src="https://img.shields.io/npm/v/@vanzzz/furina-baileys/latest.svg"></a>
  <a href="https://www.npmjs.com/package/@vanzzz/furina-baileys"><img alt="npm next" src="https://img.shields.io/npm/v/@vanzzz/furina-baileys/next.svg"></a>
  <a href="https://nodejs.org/"><img alt="Node.js >= 22.0.0" src="https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen.svg"></a>
  <a href="NOTICE.md"><img alt="License MIT AND Apache-2.0" src="https://img.shields.io/badge/license-MIT%20AND%20Apache--2.0-blue.svg"></a>
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript" src="https://img.shields.io/badge/typescript-5.9-blue.svg"></a>
  <a href="package.json"><img alt="Dual CJS/ESM" src="https://img.shields.io/badge/module-dual%20CJS%2FESM-brightgreen.svg"></a>
</p>

<p align="center"><code>v1.8.0-furina</code> · Upstream Base: <code>WhiskeySockets/Baileys v7.0.0-rc14</code> · <code>Node.js >= 22.0.0</code></p>

> [!CAUTION]
> **Breaking changes:** Baileys v7 (`7.0.0-rc14`) memperkenalkan perubahan besar pada koneksi,
> `WAProto`, LID, dan Auth State. Baca [panduan migrasi lengkap](docs/upgrade-notes.md)
> dan [migration guide upstream](https://whiskey.so/migrate-latest) sebelum naik versi.


> **TL;DR:** `@vanzzz/furina-baileys` adalah fork produksi dari Baileys v7
> (upstream `v7.0.0-rc14`) untuk bot WhatsApp dengan Auth Store multi-backend,
> broadcast CRM, rich messages, anti-ban, dan stability layer. Node.js >= 22.0.0,
> TypeScript, dual CJS/ESM. Bukan official WhatsApp API.

### Compatibility Matrix

| Komponen | Nilai |
|---|---|
| Node.js | >= 22.0.0 |
| Upstream base | WhiskeySockets/Baileys v7.0.0-rc14 (commit 7e7b075) |
| Module | Dual CJS + ESM |
| TypeScript | 5.9 (declarations included) |
| Driver opsional | pg, better-sqlite3, mongodb, redis, @nekodb/client |

### When to use / When not to use

- Gunakan jika Anda membutuhkan bot WhatsApp multi-device dengan storage sesi yang dapat dipindah antar backend, retry/backoff, broadcast CRM, dan builder pesan.
- Gunakan jika Anda siap mengelola session/auth store, pairing ulang, dan batas platform WhatsApp sendiri.
- Jangan gunakan jika Anda mengharapkan API resmi WhatsApp, SLA, atau dukungan langsung dari Meta.
- Jangan gunakan untuk spam, blast tanpa izin, scraping, stalking, atau otomasi yang melanggar ToS.

### Fitur Inti WhatsApp (diwarisi dari Baileys v7)

- Groups & communities: create, participants, invite
- Newsletters/channels: follow/unfollow, metadata
- Status/Stories
- Privacy settings: last seen, online, read receipts
- Profile picture, presence, typing, read receipts
- Labels, chat actions: pin, archive, mute

### API Utama

`makeWASocket`, `useMultiFileAuthState`, `usePostgreSQLAuthState`,
`createSafeSaveCreds`, `closeAuthState`, `MessageBuilder`, `RichMessageBuilder`,
`RateLimiter`, `StabilityManager`, `migrateAuthState`, `exportAuthState`

### Limitations & Safety

- Bukan official WhatsApp API; risiko ban tetap ada.
- Tidak untuk spam, blast, scraping, stalking, atau anti-abuse evasion.
- Node.js >= 22.0.0 wajib.
- Guard anti-folch bersifat opt-in (default `false`).
- Enkripsi at-rest bergantung pada OS/DB; library tidak menyediakan layer enkripsi sendiri.

### Informasi Versi & Basis Fork

- **Versi Paket Fork:** `@vanzzz/furina-baileys@1.8.0-furina` (output dual CommonJS & ESM, TypeScript 5.9).
- **Titik & Asal Fork Upstream:** Di-fork dari repositori resmi [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) pada tag rilis **[v7.0.0-rc14](https://github.com/WhiskeySockets/Baileys/releases/tag/v7.0.0-rc14)** (commit sinkronisasi `7e7b075`), yaitu rilis kandidat ke-14 dari generasi Baileys v7 yang menjadi titik potong terakhir sebelum pengembangan mandiri fork ini.
- **Karakteristik Basis `v7.0.0-rc14`:** Merombak protokol WhatsApp Web ke arsitektur Baileys v7 dengan dukungan identitas ganda LID (`@lid`) dan PN (`@s.whatsapp.net`) lewat `remoteJidAlt`, pembaruan skema protobuf `WAProto`, mekanisme *Trusted Contact token* (`tctoken`), serta penyesuaian siklus sinkronisasi *App State* dan *Auth State*.
- **Syarat Runtime Fork:** `Node.js >= 22.0.0` (Node.js 20 sudah End-of-Life; menggunakan dependensi murni JavaScript tanpa kompilasi native wajib sehingga ringan dijalankan di VPS maupun Termux Android).
- **Lapisan Tambahan di Atas `v7.0.0-rc14`:** Multi-backend `AuthStore` (SQLite, MongoDB, Redis) + `closeAuthState`, CRM Broadcast & `RateLimiter` anti-ban, `MessageBuilder` (17 tipe tombol) & `RichMessageBuilder` (A2UI), integrasi donasi Trakteer/Saweria, preset eksperimental `Browsers.businessAndroid('Chrome')` (`SMB_ANDROID`), serta *hardening* keamanan (`basic-ftp` 6.2.4 dan `execFile` pada thumbnail video). Termasuk opt-in anti-folch guard untuk `newsletterFollow` (`guardNewsletterFollow`, `onBlockedNewsletterFollow`). Lihat [CHANGELOG.md](CHANGELOG.md) untuk riwayat lengkap dan [DIFF-UPSTREAM.md](DIFF-UPSTREAM.md) untuk detail fork. Hardening P0: PostgreSQL advisory lock key deterministik, file session lock `wx`, dan `keys.set` sequential fail-fast.

---

## ✨ Fitur Utama

**Inti bot**

- **Bot WhatsApp berbasis Baileys** — socket Noise/protobuf langsung, tanpa browser dan tanpa Selenium
- **Multi-device support** — device suffix, agent suffix, dan LID/PN duality ditangani lewat helper JID
- **Message detection 97 tipe** — termasuk view-once, reaction, dan interactive response
- **Button & carousel** — 17 tipe button native, plus `MessageBuilder` fluent untuk compose pesan kompleks
- **AI Rich Message** — `RichMessageBuilder`/`ORich` untuk teks kaya, code, tabel, embedded screens (A2UI), album, tombol native, dan DSL markdown (`parseRichMarkdown`)
- **Donation Integrations (Trakteer & Saweria)** — listener WebSocket donasi opsional dengan dukungan multi-target JID (PC, Grup, Channel)
- **Multi-backend auth store** — `useSQLiteAuthState`/`useMongoDBAuthState`/`useRedisAuthState`/`usePostgreSQLAuthState` (driver di-install manual; NekoDB optional peer — Experimental/Unverified Optional Adapter) di atas kontrak `AuthStore`; hardening: atomic per-file writes, `creds.json.bak` dibuat pada save pertama tanpa `.bak` valid dan dirotasi setelahnya, primary valid dengan `.bak` hilang/invalid diperbaiki dari primary, primary korup/hilang dengan `.bak` valid dipulihkan saat pembacaan, primary hilang dengan `.bak` invalid tetap error saat pembacaan (penulisan creds baru dapat menggantinya), `onCorruptKey`, `onRecovery`, `lockSession`, `createSafeSaveCreds`
- **Username management** — `checkUsername`, `setUsername`, `getMyUsername`, `findUserByUsername`
- **Message search index** — `MessageSearchIndex` untuk pencarian full-text & regex atas riwayat pesan
- **Scheduler & auto-reply** — `MessageScheduler` untuk pesan terjadwal, `AutoReplyEngine` untuk balasan berbasis aturan
- **Anti-spam filter** — `AntiSpamFilter.checkMessage`/`scanLink`, heuristik offline tanpa mengirim data ke pihak ketiga

**Anti-ban**

- **Rate limiter per menit dan per jam** — `RateLimiter`, rolling window, akurasi lintas panggilan paralel
- **Quarantine 403 persisten** — grup/kontak yang menolak 403 dicatat ke disk, bukan hanya di memori
- **Delivery tracking** — status `messages.update` dengan buffer untuk update yang datang sebelum record terdaftar
- **Health guard** — risk score, auto-pause saat risiko tinggi, dan latch per jendela konten
- **Timing manusia** — `jitter`, `waitForSendWindow`, `humanSend`, plus profil `ori` dan `business`

**Produksi**

- **Stabilizer koneksi** — `StabilityManager` dengan statistik, backoff, dan mode stealth
- **Broadcast CRM** — segmentasi customer (termasuk whitelist `jids`), template spintax, dan kanal newsletter
- **Retry & backoff** — percobaan ulang dengan klasifikasi error 403/408/440/411
- **Identity resolver** — mapping LID ↔ PN dua arah, pencarian @username via USync (mendukung akun ORI & WhatsApp Business/SMB), dan util link wa.me

> Setiap listener punya jalur pelepasan (`dispose()`) dan setiap buffer punya batas, jadi uptime panjang tidak menyebabkan buildup.

---

## 📦 Instalasi

```bash
npm install @vanzzz/furina-baileys
```

atau

```bash
yarn add @vanzzz/furina-baileys
```

atau

```bash
pnpm add @vanzzz/furina-baileys
```

**Kebutuhan:** Node.js >= 22.0.0 (Node.js 20 sudah End-of-Life; library memblokir versi lebih lama saat install). TypeScript >= 5 opsional — library sudah dikompilasi.

---

## 🌍 Quick Start (Multi-Platform & Akun)

Semua contoh memakai ESM, sesi terpisah per mode, dan nomor contoh yang harus diganti.
Simpan setiap sesi di folder berbeda; jangan menyalin folder sesi antar mode.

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
```

### Linux / Ubuntu (disarankan untuk server & VPS)

Preset ini kompatibel untuk WhatsApp Messenger reguler maupun WhatsApp Business.

```javascript
const sock = await start('session-ubuntu', Browsers.ubuntu('Chrome'))
```

### Windows & macOS Desktop

Aktifkan `syncFullHistory: true` bila bot membutuhkan riwayat chat awal.

```javascript
const sockWindows = await start('session-windows', Browsers.windows('Desktop'), {
  syncFullHistory: true
})
const sockMac = await start('session-macos', Browsers.macOS('Desktop'), {
  syncFullHistory: true
})
```

### Mode Pendamping Android (eksperimental)

```javascript
// WhatsApp Messenger reguler
const sockAndroid = await start('session-android', Browsers.android('Chrome'))

// WhatsApp Business (SMB_ANDROID)
const sockBusiness = await start('session-business', Browsers.businessAndroid('Chrome'))
```

> [!WARNING]
> Mode `android` dan `businessAndroid` bersifat eksperimental. Pairing harus dimulai
> dari folder sesi kosong; folder sesi WhatsApp Web lama tidak dapat dipakai ulang.
> Gunakan nomor cadangan terlebih dahulu dan siapkan jalur pairing ulang bila sesi
> ditolak atau terputus.

---

## 🧩 ESM Quick Start: File Auth Store dengan Atomic Writes (1.8.0-furina-rc.3)

```js
import { makeWASocket, useMultiFileAuthState, createSafeSaveCreds } from '@vanzzz/furina-baileys'

const { state, saveCreds } = await useMultiFileAuthState('./auth_info', {
  onCorruptKey: 'quarantine',
  lockSession: true,
  onRecovery: (e) => console.warn('auth recovery:', e.type, e.quarantinedTo)
})

const safeSaveCreds = createSafeSaveCreds(saveCreds, {
  onError: (err) => console.error('saveCreds failed:', err)
})

const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', safeSaveCreds)
```

Atomic per-file writes (`.tmp` + `fsync` + `rename`); `creds.json.bak` dibuat
pada save pertama tanpa `.bak` valid; save berikutnya dengan primary valid
merotasi primary lama ke `.bak`. Primary valid dengan `.bak` hilang atau invalid
akan membuat/memperbaiki `.bak` dari primary saat pembacaan atau save identik;
backup valid yang sudah ada tidak ditimpa. Primary yang korup atau hilang dengan
`.bak` valid dipulihkan otomatis saat pembacaan/startup; primary hilang dengan
`.bak` invalid menyebabkan error saat pembacaan, bukan sesi baru. Penulisan creds baru dapat mengganti `.bak`
yang invalid. Untuk memulai identitas baru, hapus file auth lama secara
eksplisit. Quarantine retention (max 20 `.corrupt-*`) dan session lock
best-effort/process-scoped tersedia untuk Termux/VPS.
Lihat [docs/auth-stores.md](docs/auth-stores.md).
Hardening P0: deterministic PostgreSQL `advisoryLockKey`, file session lock with exclusive create (`'wx'`) + token ownership, and sequential fail-fast `keys.set`.

## 🧩 ESM Quick Start: Pure-JS PostgreSQL Auth Store

```bash
npm install pg
```

```js
import { makeWASocket, usePostgreSQLAuthState, closeAuthState } from '@vanzzz/furina-baileys'
import pg from 'pg'

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()

const auth = await usePostgreSQLAuthState(client, {
  lockSession: true,
  ownership: 'owned'
})
const { state, saveCreds } = auth

const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)

// saat bot mati:
await closeAuthState(auth)
```

`lockSession` memakai advisory lock PostgreSQL yang **session-scoped** dan
best-effort. Lock ini dapat mengoordinasikan instance yang memakai database
dan key yang sama bila lock dipegang pada koneksi yang sama. `pg.Pool` tidak
menjamin `pg_try_advisory_lock` dan `pg_advisory_unlock` berjalan pada koneksi
yang sama, jadi gunakan `pg.Client` khusus atau koneksi yang di-pin untuk lock
yang lebih dapat diandalkan. Ini bukan distributed lock umum.

`pg` adalah pure JavaScript (tanpa `node-gyp`). Lihat [docs/auth-stores.md](docs/auth-stores.md)
untuk SQLite (`WAL` + `synchronous=FULL`), MongoDB, Redis, NekoDB, `migrateAuthState`,
dan `exportAuthState` / `importAuthState`.

## 🛡️ Keamanan & Anti-Folch Guard (1.8.0-furina-rc.3)

Library ini tidak memanggil `newsletterFollow` secara otomatis atau tersembunyi. Guard ini hanya memblokir panggilan programatik ke `sock.newsletterFollow(jid)`; `newsletterUnfollow` tetap diizinkan. Default `false`, jadi perilaku lama tidak berubah.

### Full block mode

```javascript
import { makeWASocket, useMultiFileAuthState } from '@vanzzz/furina-baileys'

const { state, saveCreds } = await useMultiFileAuthState('session')
const sock = makeWASocket({
  auth: state,
  guardNewsletterFollow: true,
  onBlockedNewsletterFollow: (jid) => console.warn('blocked newsletter follow:', jid)
})
```

### Allowlist mode

```javascript
const { state, saveCreds } = await useMultiFileAuthState('session')
const sock = makeWASocket({
  auth: state,
  guardNewsletterFollow: ['120363xxxxxxxxxx@newsletter'],
  onBlockedNewsletterFollow: (jid) => console.warn('blocked newsletter follow:', jid)
})
```

Guard menolak panggilan yang tidak diizinkan dengan `Boom` statusCode 403 dan memanggil `onBlockedNewsletterFollow` secara aman. Allowlist dinormalisasi ke huruf kecil dan spasi diabaikan.

---

## 📦 Contoh Penggunaan CommonJS (require)

### CommonJS (require)

```javascript
const { makeWASocket, useMultiFileAuthState } = require('@vanzzz/furina-baileys')

async function start() {
  // state auth disimpan di folder ./session
  const { state, saveCreds } = await useMultiFileAuthState('session')
  const sock = makeWASocket({ auth: state })

  // simpan credential setiap kali berubah
  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update
    if (connection === 'close') {
      console.log('terputus:', lastDisconnect?.error)
    } else if (connection === 'open') {
      console.log('terhubung sebagai', sock.user?.name)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages) {
      if (m.message?.conversation) {
        console.log(`${m.key.remoteJid}: ${m.message.conversation}`)
      }
    }
  })

  // kirim pesan
  await sock.sendMessage('628xxxxxxxxxx@s.whatsapp.net', { text: 'Halo dari Furina!' })
}

void start()
```

### ESM (import)

```javascript
import { makeWASocket, useMultiFileAuthState } from '@vanzzz/furina-baileys'

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('session')
  const sock = makeWASocket({ auth: state })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update
    if (connection === 'close') {
      console.log('terputus:', lastDisconnect?.error)
    } else if (connection === 'open') {
      console.log('terhubung sebagai', sock.user?.name)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages) {
      if (m.message?.conversation) {
        console.log(`${m.key.remoteJid}: ${m.message.conversation}`)
      }
    }
  })

  await sock.sendMessage('628xxxxxxxxxx@s.whatsapp.net', { text: 'Halo dari Furina!' })
}

void start()
```

---

Auth Store mendukung recovery best-effort untuk migrasi dan restore: snapshot
touched destination records, verifikasi readback, dan pemulihan nilai lama bila
gagal. Ini bukan transaksi atomic; hentikan writer dan jangan aktifkan destination
yang reject. SQLite mendukung nama literal ber-quote dan `schema.table` secara
konsisten. Lihat [kontrak recovery dan ownership](docs/auth-stores.md).

Wrapper DB milik library tetap berbentuk `{ state, saveCreds }`. Untuk resource
yang dimiliki library, gunakan `await closeAuthState(auth)`; helper ini idempotent
dan menunggu operasi yang sudah admitted. Read failure diteruskan sebagai error,
bukan dianggap session hilang. Recovery memeriksa konflik dan SQLite mendukung
conditional rollback; backend tanpa capability atomic tetap wajib offline/exclusive.
Lihat [upgrade notes](docs/upgrade-notes.md) untuk perbedaan branch pengembangan
dan package npm terakhir.

## 🔄 Migrasi dari `furina-baileys`

Paket ini menggantikan paket unscoped `furina-baileys`.

**1. Install paket baru:**

```bash
npm install @vanzzz/furina-baileys
```

**2. Ganti nama import:**

```diff
- const { makeWASocket } = require('furina-baileys')
+ const { makeWASocket } = require('@vanzzz/furina-baileys')
```

```diff
- import { makeWASocket } from 'furina-baileys'
+ import { makeWASocket } from '@vanzzz/furina-baileys'
```

**3. Tidak ada perubahan API besar.** Semua fungsi, opsi, dan event tetap sama. Yang berubah hanya nama paket.

Kalau package `furina-baileys` lama masih terpasang di project yang sama, tidak masalah — keduanya bisa hidup berdampingan.

---

## 📚 Dokumentasi

Ringkasan di atas adalah pintu masuk. Dokumentasi lengkap dipisah per topik supaya mudah dicari dan tetap ringkas di halaman npm.

| Topik | Isi |
|---|---|
| [Getting Started](docs/getting-started.md) | Koneksi dasar, pairing device, quick start |
| [Antiban](docs/antiban.md) | Cara aktifkan & konfigurasi anti-ban, `waitForSendWindow`, `getProfile`, `RateLimiter` |
| [Stability](docs/stability.md) | Reconnect, backoff eksponensial, stealth mode, `StabilityManager` |
| [Broadcast CRM](docs/broadcast-crm.md) | Segmentasi customer, template spintax, kanal newsletter, alur end-to-end |
| [Message Builder](docs/message-builder.md) | 17 tipe button, carousel, `MessageBuilder`, button tracker |
| [AI Rich Message](docs/ai-rich-message.md) | Teks kaya, code/tabel, embedded screens, album, tombol, DSL markdown |
| [VoIP (Fondasi)](docs/voip.md) | Deteksi panggilan masuk & penolakan call (eksperimental) |
| [Commerce](docs/commerce.md) | Payment request, katalog produk, fetch catalog bisnis |
| [Multi-Backend Auth Store](docs/auth-stores.md) | File/SQLite/MongoDB/Redis/PostgreSQL/NekoDB (NekoDB: Experimental/Unverified Optional Adapter) lewat kontrak `AuthStore` |
| [Upgrade Notes](docs/upgrade-notes.md) | Perubahan branch pengembangan dan batas kompatibilitas |
| [DIFF-UPSTREAM.md](DIFF-UPSTREAM.md) | Perbedaan dari upstream Baileys |
| [Utilities](docs/utilities.md) | Username Manager, Search Index, Scheduler, Auto-Reply, Anti-Spam, HD Media |
| [Event Invites](docs/events.md) | Undangan acara (event) untuk chat/grup |
| [Integrasi Trakteer](docs/integrations/trakteer.md) | Listener WebSocket donasi Trakteer (opsional) |
| [Integrasi Saweria](docs/integrations/saweria.md) | Listener WebSocket donasi Saweria (opsional) |
| [Resolver](docs/resolver.md) | Mapping LID ↔ PN dua arah, query USync, util link `wa.me` |
| [Message Detection](docs/message-detection.md) | Mengenali 97 tipe pesan WhatsApp |
| [Troubleshooting](docs/troubleshooting.md) | Masalah umum, reconnect, session, rate limit, delivery, quarantine |
| [API Reference](docs/api-reference.md) | Daftar API publik yang tersedia |

👉 **[Mulai dari beranda docs/](docs/index.md)**

---

## ☕ Dukung Proyek Ini

Jika library ini bermanfaat untuk bot WhatsApp kamu, kamu bisa memberikan dukungan melalui:
- [Saweria](https://saweria.co/Avandy)
- [Trakteer](https://trakteer.id/Avandy_X_Furina)

Dukungan kamu sangat berarti untuk keberlangsungan proyek ini!

---

## 📢 Official WhatsApp Channel

Pengumuman rilis, catatan update, dan informasi penting soal Furina-Baileys
diumumkan lewat channel WhatsApp resmi:

**https://whatsapp.com/channel/0029VbDSKZTJ93wMmFEmGH0s**

Channel ini murni **informasi** — bukan tempat diskusi atau tanya jawab.

Mengikutinya sepenuhnya **manual**: silakan buka link di atas dari HP atau
WhatsApp Web, lalu tekan **Follow**. Library ini tidak membuat prompt CLI,
tidak mencetak apa pun ke console saat bot menyala, dan tidak melakukan API
call apa pun terkait channel ini — mengikuti channel atau tidak tidak
berpengaruh sama sekali terhadap cara kerja library.

---

## 📄 Lisensi

**MIT AND Apache-2.0**

Furina-Baileys didistribusikan di bawah lisensi **MIT AND Apache-2.0**.

- Kode asli **Baileys** dari **WhiskeySockets** berlisensi **MIT**. Lihat [LICENSE-MIT](LICENSE-MIT).
- Modifikasi dan tambahan oleh **Avandy** berlisensi **Apache License 2.0**. Lihat [LICENSE](LICENSE).
- Aturan atribusi wajib dipertahankan sesuai [NOTICE.md](NOTICE.md).

Original **Baileys** code by **WhiskeySockets** is licensed under the **MIT License**.
See [LICENSE-MIT](LICENSE-MIT). Modifications and additions by **Avandy** are licensed
under the **Apache License 2.0**. See [LICENSE](LICENSE). Attribution notices must be
retained as described in [NOTICE.md](NOTICE.md).

**Kredit yang wajib dicantumkan:**

```markdown
Built with [Furina-Baileys](https://github.com/reivalavandy06-oss/furina-baileys)
Based on [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys)
Modifications by Avandy
```

> Fork wajib mempertahankan atribusi sesuai NOTICE.md.
>
> Library ini untuk automation yang legitimate. Penyalahgunaan (spam, scam, blast tanpa izin) adalah tanggung jawab pengguna, bukan developer.

---

<div align="center">

**Made with 💙 by the Furina-Baileys team**

[Report Bug](https://github.com/reivalavandy06-oss/furina-baileys/issues) · [Request Feature](https://github.com/reivalavandy06-oss/furina-baileys/issues)

</div>
