# Upgrade Notes — Branch Pengembangan

[Indeks](index.md) · [Auth Store](auth-stores.md) · [Audit kompatibilitas Fase 13.7](architecture/api-compatibility-audit.md)

Dokumen ini menjelaskan perubahan pada jalur rilis `1.7.0-furina` dan catatan
auth store `1.8.0-furina-rc.3`. Isi branch pengembangan **belum tentu sama dengan package npm
`latest`**. Jangan menganggap fitur yang hanya ada di branch sudah tersedia dari npm
sampai rilis berikutnya dipublikasikan oleh maintainer. Nomor versi package tidak
diubah oleh dokumen ini.

## Unreleased — License clarification

- Package license clarified as **MIT AND Apache-2.0**: original WhiskeySockets/Baileys
  code remains MIT (`LICENSE-MIT`); modifications and additions by Avandy are
  Apache-2.0 (`LICENSE`). Attribution requirements are documented in `NOTICE.md`.
  No runtime behavior changes.

## 1.8.0-furina — stable

- Rilis stabil lini 1.8.0-furina (konsolidasi rc.1–rc.8): WAProto/WhatsApp Web
  `2.3000.1061142094`, `ws` `8.23.4`, Phase 14 batch 2, dan security parity
  upstream 7.3.1 (3a–3d; 3e N/A).
- Detail perubahan per rc ada di CHANGELOG; catatan upgrade per area (auth
  store, StickerAudio, product list, group admin reports/suspension, dsb.) ada
  di section rc terkait.
- Known limitations: live test tertentu belum dijalankan, advisory dev-only
  Dependabot masih terbuka, dan sebagian backport upstream masih deferred.
- Tidak ada perubahan API publik tambahan di luar yang sudah tercatat pada rc.

## 1.8.0-furina-rc.8 — Phase 14 batch 2 + security parity 7.3.1

- WAProto dan versi WhatsApp Web naik ke `2.3000.1061047659`; konstanta runtime
  disinkronkan otomatis oleh workflow `Update WAProto` dan dijaga check
  konsistensi.
- Phase 14 batch 2: batas `pendingChatUpdates` 10.000 entri, fanout SKDM grup
  tidak lagi menyertakan perangkat pengirim yang persis, dan `errorCode` retry
  diteruskan ke keputusan pembuatan ulang sesi plus cooldown MAC 5 menit.
- Security parity 7.3.1 (3a–3d): redaksi log history/sync action, batas inflate
  history sync 256 MiB, hardening argumen ffmpeg thumbnail, dan otorisasi
  retry-resend berbasis penerima tercatat/anggota grup. Bagian PN-vs-LID
  same-digits tidak berlaku karena fork tidak memproses group history bundle.
- Tidak ada perubahan API publik yang disengaja pada rilis ini.

## 1.8.0-furina-rc.7 — Sinkronisasi proto/version + hardening workflow

- WAProto dan versi WhatsApp Web naik ke `2.3000.1060924617`; field proto kustom
  fork dipertahankan oleh penjaga fail-closed di workflow Update WAProto.
- Konstanta runtime di `src/Defaults/index.ts` dan `src/Utils/generics.ts`
  disinkronkan ke `2.3000.1060924617` agar tidak drift dari
  `src/Defaults/baileys-version.json` dan proto.
- Workflow Update WAProto dan Update WhatsApp Version kini membuat draft PR,
  menjalankan gate sebelum PR, dan tidak force-delete branch update; detail di
  CHANGELOG 1.8.0-furina-rc.7.
- Tidak ada perubahan API publik yang disengaja pada rilis ini.

## 1.8.0-furina-rc.6 — Backport selektif Baileys 7.3.0

- Security: AES-GCM tag length, TOKEN_MAP prototype lookup, BufferJSON
  reviver strict keys, dan encryptedStream maxContentLength backport dari
  upstream 7.0.3–7.2.0; test terkait lulus.
- Hardening CodeQL: URL gambar product/business wajib HTTPS + hostname
  WhatsApp valid; parser fence rich message linear, tanpa polynomial
  regex/infinite loop.
- Reliability: stanza <status> ditangani dan di-ack via handleMessage
  (backport 7.0.2 #2958); keep-alive #3146 sudah di-port: ping gagal/timeout
  menutup koneksi, semua reply termasuk IQ error dianggap hidup, grace 5
  detik, generation guard; unit test lulus, live WhatsApp NOT RUN.
- Messaging: P8a `sendProductList` mengirim `<biz><list type="product_list"
  v="2"/></biz>`; P8b `sendList` memakai `listMessage` `SINGLE_SELECT` + node
  biz yang sama; `FurinaRow.header` diabaikan di wire; live test 2026-12-25:
  tombol `Buka menu` + rows `sendList` tampil dan pilihan row terkirim balik.
  Live test 2026-12-26 (nomor kedua + WA Business): `sendList` tampil normal,
  `sendProductList` dengan productId asli tampil sebagai kartu jumlah item dan
  thumbnail baru muncul di bubble bila `productListInfo.headerImage`
  (`productId` + `jpegThumbnail`) diisi; opsi `headerImage` ditambahkan ke
  `sendProductList`. Live test 2026-12-28: `sendProductList` dari akun
  non-business memakai productId katalog bisnis lain (GraphQL read-only)
  menampilkan kartu produk lengkap; `headerImage` dengan thumbnail placeholder
  maupun gambar katalog asli keduanya tampil di bubble. `getCatalog` kini
  membaca katalog via GraphQL HTTP
  (backport read-only `4f1b4003a8`): katalog sendiri ke Facebook GraphQL dengan
  token ad-account, katalog bisnis lain ke WhatsApp catalog GraphQL; legacy IQ
  `w:biz:catalog` tidak lagi dijawab server. `getCollections`/order/writes belum
  di-backport.
- Live verification tip `a82239f6` (2026-12-26, nomor kedua via pairing code):
  DM teks, `requestLocation`, `sendList` `SINGLE_SELECT`, media JPEG, dan teks
  setelah idle 150 detik PASS. Group create/text/react/revoke PASS; catatan:
  perangkat harus tetap online setelah kirim agar SKDM/retry terlayani (exit
  terlalu cepat membuat penerima sementara melihat "menunggu pesan ini").
  Newsletter #3292 read-only PASS (metadata invite-link/jid, fetch 5 item).
  NOT RUN: status@broadcast, communities, UI group admin reports, UI presence
  linked-device, keep-alive failure, retry live paksa, dan thumbnail
  `sendProductList` dengan gambar katalog asli (unresolved).
- Live test lanjutan 2026-12-28 (tip `ec224238`, nomor kedua via pairing code):
  status reaction ❤️ PASS (detail di CHANGELOG 1.8.0-furina-rc.6);
  `groupAllowAdminReports` enable/disable + `groups.update`/metadata +
  `groupFetchAdminReports` 0→1 setelah `groupReportMessageToAdmins` =
  API-level + UI report dari HP PASS (2026-12-28: long-press pesan → "Kirim
  untuk ditinjau admin" → OKE, pesan abu-abu, fetch 1 entri);
  `groupFetchAllParticipating`
  31 grup (`addressingMode=lid`, `allowAdminReports=false`, `suspended=false`)
  ter-parse; presence: `available` saat connect sempat belum tampil, setelah
  kirim ulang ~40 detik setelah connect perangkat tertaut tampil `online`
  (PASS dengan catatan timing); `sendProductList` + `headerImage` (placeholder
  & gambar katalog asli) PASS; reaction removal PASS (emoji hilang dari viewer
  list). NOT RUN: `suspended=true`, keep-alive failure, retry live paksa,
  communities/status@broadcast di luar status reaction.
- Group admin reports (#3132): API `groupAllowAdminReports`,
  `groupFetchAdminReports`, `groupReportMessageToAdmins`, metadata
  `allowAdminReports`, `GroupAdminReport`, notifikasi `allow_admin_reports`/
  `not_allow_admin_reports` → `groups.update`; unit test lulus, live API-level
  + UI report dari HP 2026-12-28 PASS.
- Retry/receipt/event-buffer reliability: retry budget hardening (#3107/#3149/
  #3084), ack fallback saat receipt gagal (#3143), merge contact update dan
  antrian chat initial-sync (#3168/#3152); unit test lulus, live WhatsApp NOT RUN.
- QR/routing: `routingInfo` hanya untuk endpoint default (#3137); timer QR
  dipasang sebelum emit (#3250); presence dikirim tanpa push name (#3195);
  unit test lulus; live presence linked-device 2026-12-28 PASS dengan catatan
  timing (perlu kirim ulang `available` ~40 detik setelah connect agar tampil
  `online`; penyebab belum dipastikan); skenario tanpa push name belum diuji
  live.
- Retry sessions (#3305): canonical LID session id, fallback base-key cache,
  offline retry key-bundle guard; unit test lulus, live WhatsApp NOT RUN.
- Communities (#3319): `<linked_groups parent_group_jid>` untuk leave,
  promote/demote dalam `<admin>` + phoneNumber, accept invite dari `<group>` atau
  `<membership_approval_request>`, `<group_join>`, metadata `default_sub_group`
  + participant lid/phoneNumber/username + addressing_mode dari atribut; unit
  test lulus, live WhatsApp NOT RUN.
- Newsletter (#3292): metadata dari field top-level reply `XWA2Newsletter`
  (raw reply tetap disimpan), channel link sebagai invite key, tipe
  `NewsletterMetadata` diperluas; `newsletterFetchMessages` memisahkan post
  (`<messages type="jid">` ke `S_WHATSAPP_NET`) dan update (`<message_updates
  since>` ke channel), mendukung `before`, menolak `since` tanpa cursor atau
  kedua cursor; unit test lulus; live test 2026-12-26 read-only PASS:
  `newsletterMetadata` invite-link + jid, `newsletterFetchMessages` 5 item;
  follow/send NOT RUN.
- Status/group keys (#3278 + gap #3277): reaction removal `edit="7"`, revoke
  key status/group mengisi remoteJid + participant ter-normalisasi, delete
  memakai jid bila remoteJid kosong, react/delete group/status mengisi
  remoteJid + participant tanpa mutasi caller, SKDM status tanpa mediatype/
  decrypt-fail; `resolveStatusAddressing` fork tetap dipakai; unit test lulus,
  live WhatsApp NOT RUN.
- Status reaction (#3150, upstream `64e06c65d0`): reaksi/like ke
  `status@broadcast` dikirim pairwise ke poster status + perangkat sendiri
  (empty `<enc type="skmsg">`, meta `content_type="add_on"`, target PN→LID
  bila mapping ada), retry memakai addressing status; unit test 6/6 dan full
  Jest 147 suites / 2032 tests lulus; live test 2026-12-28 PASS: reaction ❤️
  dari nomor kedua muncul di viewer list status pemilik (sebelum fix ditolak
  `smax-invalid (479)`); reaction removal live PASS 2026-12-28 (text kosong,
  emoji hilang dari viewer list); `adb36b9f`
  (`decrypt-fail: hide` pada retry enc) belum di-port.
- Receipts/version fetch (#3304/#3266): deteksi LID/hosted-LID dan
  status@broadcast receipt; timeout AbortSignal 10s untuk fetch versi; unit test
  lulus, live WhatsApp NOT RUN.
- Groups (#3320/#3314): batch fetch participating groups truncated (50k
  peserta), accept invite membership approval, revoke error check, timestamp
  opsional; group invite `groupType` + `jpegThumbnail` best-effort; unit test
  lulus, live WhatsApp NOT RUN.
- Socket/messages kecil (#3310/#3316/#3317/#3272, #3308/#3307/#3303/#3322):
  server ping reply, WebSocket close grace+terminate, flush event buffer saat
  end, refresh reachout timelock 463; ptv/media cache reset, document
  title/thumbnail/pageCount, quoted tanpa key/content. Unit test lulus, live
  WhatsApp NOT RUN.
- History sync PDO (#2853): atribut `privacy_sensitive="1"` hanya untuk
  `HISTORY_SYNC_ON_DEMAND`; unit test lulus, live WhatsApp NOT RUN.
- Ditunda (fondasi belum ada di fork / butuh live test): placeholder resend
  guards #3142 + upsert-buffer #3156 (fork masih memakai placeholder resend
  lama tanpa lock manager/absorbedMessageChanges), dan media readers #3240
  (modul `audio-duration.ts` belum ada di fork). Jangan dianggap sudah tersedia.
- Pairing code: lifecycle pairing-code fix (backport `fa33f59699` #3104 +
  `6b5b9b0d8b` #3016) — reconnect memakai registration node saat pairing pending,
  guard stage `primary_hello` + ack reference-only, nonce 1 byte, `companion_hello`
  via RPC + rollback creds bila ditolak. Test 8/8 lulus (4 gagal tanpa fix);
  live test 2026-12-25 PASS: pairing code tersambung, DM teks, `requestLocation`,
  `sendList` `SINGLE_SELECT`, dan teks setelah idle 150 detik diterima.
- Legacy list: `sendButton` satu button `list` dirouting ke `listMessage`
  `SINGLE_SELECT` + biz `product_list` v2; mixed/header media/`viewOnce` ditolak;
  `MessageBuilder.addButton({ type: 'list' })` deprecated (warning) → `sendList`;
  perilaku legacy `single_select` dipertahankan; live WhatsApp NOT RUN.
- Low-risk backport: `readInt` unsigned 32-bit (#3201), JID encode lossless
  round-trip (#3206), reporting token parser bounds/varint/nesting (#3208), dan
  registration id 1..16380 (#3204); export `getReportingTokenContent` additive.
  Test terkait lulus; live WhatsApp NOT RUN.
- Retry requester (#3237) + P12: resend hanya ke device peminta (termasuk primary),
  `participant.count` benar, plain ack retry/ignored-JID, `assertSessions` tanpa
  force, `forgetGroupSenderKey` per device + fallback reset seluruh group; custom
  `messageRetryManager`/base-key/session-recreation/`placeholderResendCache`
  dipertahankan. P12: `patchForRecipients` normalisasi dua bentuk hook, retry pakai
  hook, own-device DSM/`messageContextInfo`, Boom 400 bila hook tanpa message,
  SKDM non-pairwise, requester tidak ditambah ke fan-out (retry dienkripsi sekali,
  fix upstream `9e02804ba5`). Defer `patchInteractiveMessageForDevice` +
  labels/chat-utils/docs `.mdx`; hosted LID mapping belum diuji live; live
  WhatsApp NOT RUN.
- Reliability P14: `shouldIgnoreJid` kini berlaku untuk stanza `message`
  (bukan hanya `receipt`): own-account `category="peer"` tidak di-drop, own-device
  1:1/retry dievaluasi ke `recipient` (kecuali Meta AI), retry grup tetap
  diproses, plain ack ignored-JID tidak berubah (upstream #3145). Offline node
  processor mereset `isProcessing` di `finally` bila `yieldToEventLoop` reject
  atau `isWsOpen` throw (upstream #3148). `KeyedMutex.exclusive(task)` menunggu
  task keyed yang sudah masuk dan menahan yang baru, tanpa mengubah `mutex(key,
  task)`/`makeMutex` (upstream #3058; tanpa overload unkeyed/warning). Unit test
  lulus; live WhatsApp NOT RUN.
- Messaging: `requestLocation` (#3175) didukung lewat `generateWAMessageContent`
  (branch `hasNonNullishProperty(message, 'requestLocation')` →
  `requestLocationMessage`), backport upstream `8f3acd03`; proto sync targeted
  menambahkan `Message.requestLocationMessage` field 136 + nested
  `RequestLocationMessage` (`contextInfo=1`) pada versi proto tetap
  `2.3000.1058448691`; bindings diregenerasi dengan `protobufjs-cli ^2.7.1` +
  regex `fix-imports` CLI 2; unit test lulus, live test 2026-12-25: bubble
  permintaan lokasi muncul di chat penerima.
- Group suspension (backport #3194): `GroupMetadata.suspended?` dibaca dari
  `<suspended/>`; notifikasi `suspended`/`unsuspended` memancarkan `groups.update`
  tanpa system message; merge `groups.update` di event-buffer memakai update
  terbaru, actor mengikuti update terbaru, `desc: undefined` dipertahankan.
  Unit test lulus; live WhatsApp NOT RUN.
- Media: `getAudioWaveform` menyalin buffer (`new Uint8Array(audioData)`) sebelum
  `audio-decode` agar Buffer view dari pool tidak membaca byte sebelum audio
  (#3233); headers dinormalisasi lewat `toHeaderRecord`/`headersForRedirect`
  sehingga semua bentuk `HeadersInit` diterima dan redirect upload lintas origin
  tidak membawa kredensial (#3238), `link-preview.ts` custom SSRF/header
  allowlist dan logika MAC/range custom dipertahankan; ranged download mengembalikan
  byte exact untuk `startByte` tanpa `endByte` dan chunk IV < 16 byte (#3108).
  Unit test lulus; live WhatsApp NOT RUN.
- Ditunda: `requestLocationUpdateMessage` (field 138), full proto sync PR #7
  (breaking, di-revert di master), `patchInteractiveMessageForDevice`, label
  fields/chat-utils, dan docs `.mdx` (lihat docs/architecture/wa-proto-schema-drift.md).
- Batas: base upstream tetap v7.0.0-rc14; ini bukan full-sync 7.3.0.
  cta_copy/interactive 7.2.0 dan LID/protocol belum di-port; `sendButton` single
  list sudah dirouting ke `sendList`, dan MessageBuilder `list` deprecated
  (warning) — legacy `single_select` dipertahankan. Defer
  `patchInteractiveMessageForDevice`, label fields/chat-utils, dan docs `.mdx`.

## 1.8.0-furina-rc.5 — Security hardening, dependency, dan kompatibilitas

- Security: rantai sertifikat Noise diverifikasi penuh (intermediate dan leaf
  issuer/signature) dan leaf key diikat ke server static key; `Curve.verify`
  menolak signature invalid; retry cache hanya berisi pesan yang dikirim device
  ini; host/directPath media divalidasi, MAC trailer full download diverifikasi,
  dan error stream diteruskan ke caller; stanza handler diisolasi; link preview
  memakai fetcher public-only dengan redirect tervalidasi, header credential
  dibatasi ke origin awal, thumbnail memakai fetcher aman, dan `proxyUrl`
  ditolak eksplisit; sender key group id divalidasi; libsignal 6.0.1 menutup
  logging session key material.
- Dependency: jimp 2 (peer `^1.6.1 || ^2.3.1`), audio-decode 3 (peer
  `^2.1.3 || ^3.12.0`), better-sqlite3 peer `^13.2.0`, link-preview-js 6, serta
  p-queue 10, ESLint 10, Prettier 3.10.3, @types/node 22, protobufjs 8,
  music-metadata 13, dan @hapi/boom 10.
- Redis: `useRedisAuthState` mengirim options eksplisit `RESP: 2` dan
  `commandOptions.timeout: 30_000`. Ini mempertahankan perilaku protocol dan
  tidak mewarisi default redis 6. Client `redis@6.4.0` lulus integration 7/7
  terhadap Redis server 8.0.2 lokal; peer `redis` diperluas ke
  `^5.0.0 || ^6.0.0`. Server Redis 6 belum diuji terpisah.
- MongoDB: driver 7 sudah diuji live di Atlas dengan `mongodb@7.10.1` dan
  namespace default `fuit` (37 byte); integration suite lulus 7/7, dan peer
  `mongodb` sudah dinaikkan ke `^6.0.0 || ^7.0.0`.
- Sound sticker tetap hanya menerima Ogg Opus; MP4/M4A ditolak Boom 400 sebelum
  upload dan playback MP4/M4A tidak didukung.
- Test: timeout global Jest 30 detik; timeout test fsync/integration disesuaikan
  dan fixture conformance auth memakai `os.tmpdir()`.
- Batas: upstream base tetap `v7.0.0-rc14`; libsignal 7 belum dipakai dan
  sinkronisasi upstream 7.2.3 belum dilakukan.

## 1.8.0-furina-rc.4 — StickerAudio dan Sound Sticker Ogg-only

- StickerAudio (experimental): schema `WAProto`, normalisasi receive, dan pengiriman
  `{ sticker, sound }` dengan batas sound 1 MB / 30 detik.
- Sound sticker hanya menerima **Ogg Opus**. MP4/M4A ditolak Boom 400 sebelum upload:
  payload dan download MP4/M4A valid, tetapi playback gagal di client target yang
  diverifikasi (AAC-in-M4A maupun Opus-in-MP4). Batas 1 MB dan 30 detik tidak berubah.
- Playback DM Ogg dan playback grup Ogg **user-reported OK** pada perangkat target.
  Receipt/ack dan stanza lengkap belum tertangkap; sender pending anomaly dan error
  session `Bad MAC` pada retest grup masih terbuka dan perlu diagnosis terpisah.
- `isAnimated` dideteksi otomatis dari header WebP untuk Buffer, stream, dan file.
- Default WhatsApp Web version dinaikkan ke `2.3000.1058448691` setelah versi lama
  ditolak `405`.
- Dependency: `ws` 8.23.2 (GHSA-37g9-w4hg-h9qr) dan refresh dev resolutions
  (cross-spawn, minimatch, glob, node-gyp, tar, serta minor/patch terkait).
  Production audit bersih; dev advisory turun 34 -> 4 (css-what dev-only dan
  deprecation eslint). Ini bukan klaim bahwa semua CVE sudah fixed.
- Dokumentasi: `docs/architecture/audio-sticker-wire.md` dan aturan impact analysis
  di `AGENTS.md`.
- Catatan: MP4/M4A tidak didukung untuk playback, jalur grup belum bebas masalah,
  dan dependency belum semuanya latest; Wave 1b/2 belum selesai.

## 1.8.0-furina-rc.3 — Auth Store Hardening

- File auth: `.bak` dibuat pada save pertama tanpa `.bak` valid; primary hilang
  dengan `.bak` valid dipulihkan; `.bak` invalid saat primary hilang adalah
  error; primary valid akan memperbaiki `.bak` yang hilang/invalid tanpa
  menimpa backup valid.
- File auth: session lock diambil sebelum sweep `.tmp`/prune quarantine dan
  dilepas saat startup gagal.
- PostgreSQL: `schema` kini menentukan schema tabel untuk query dan `autoCreate`.
  Isi `table` tanpa schema bila memakai `schema`, atau gunakan
  `table: 'schema.table'` tanpa `schema`.
- PostgreSQL: dokumentasi `lockSession` menegaskan advisory lock session-scoped;
  gunakan `pg.Client` khusus atau koneksi yang di-pin untuk lock yang lebih
  dapat diandalkan.
- Redis: prefix kosong ditolak; `keys()`/`clear()` hanya menyentuh literal
  prefix.
- SQLite: file DB/WAL/SHM yang ada saat init di-`chmod 0600` pada POSIX.
- NekoDB: hanya dokumen dengan owner mark yang dibaca/diubah/dihapus.
- Key file dengan backslash/exact `.`/`..` disanitasi; migrasi manual jika
  pernah memakai key backslash.
- `remove()` file store meneruskan error filesystem selain ENOENT.

## Node.js

Package membutuhkan **Node.js >= 22.0.0**. Node.js 20 sudah End-of-Life dan tidak
lagi didukung. Build CJS memuat shared `WAProto` yang berupa ESM, sehingga runtime
modern dengan dukungan `require(esm)` diperlukan.

## Panduan Migrasi Lengkap dari Upstream Baileys v6 ke v7 (`7.0.0-rc14`) & `1.7.0-furina`

Bagian ini merangkum perubahan yang perlu diperiksa saat memindahkan bot dari
upstream Baileys v6 ke jalur `7.0.0-rc14` / `1.7.0-furina`. Tidak semua perubahan
kompatibel secara otomatis; uji ulang pairing, penyimpanan sesi, dan alur pesan.

### ES Modules dan Node.js

- Gunakan **Node.js >= 22.0.0**. Node.js 20 sudah End-of-Life.
- Upstream v7 berorientasi ESM. Paket ini tetap menyediakan **dual CJS/ESM**:
  `lib/esm/package.json` bertipe `module`, `lib/cjs/package.json` bertipe
  `commonjs`, dan root package tidak dipaksa menjadi `"type": "module"`.
- `import` dan `require` sama-sama didukung. Jangan mencampur default export lama
  dengan named export baru; periksa ulang import `makeWASocket`, `proto`, dan
  helper Auth Store.

### LID (`@lid`) vs Phone Number (`@s.whatsapp.net`)

- Identitas tidak lagi selalu berupa phone-number JID. Kontak dapat memakai
  **LID** (`@lid`) atau **PN** (`@s.whatsapp.net`).
- Jangan membandingkan JID mentah untuk menentukan identitas yang sama. Gunakan
  helper JID dan resolver LID ↔ PN yang disediakan library.
- Mapping LID/PN disimpan di Auth State sebagai Signal key `lid-mapping`, dengan
  entri balik `_reverse`. Jangan menghapus, memfilter, atau memigrasikan key ini
  secara manual. Jika mapping hilang, sesi dapat gagal resolve kontak atau
  mengalami error pengiriman.
- Backend Auth Store harus mempertahankan seluruh key `lid-mapping` bersama
  `creds` dan Signal key lainnya.

### Struktur `WAProto`, `Long`, dan `whatsapp-rust-bridge`

- Field protobuf 64-bit dapat berupa `number` atau objek `Long`. Kode lama yang
  memanggil `.hydrate()` pada field tersebut harus diperbarui; gunakan helper
  `toNumber` atau API protobufjs yang sesuai. Jangan mengarang field baru.
- Package bergantung pada `whatsapp-rust-bridge` `0.5.5`. Bridge bersifat ESM-only,
  sehingga build CJS tidak memuatnya secara langsung; jalur LT hash tetap memakai
  implementasi JS yang kompatibel. Jangan mengubah algoritma atau format session
  Signal hanya untuk menghindari bridge.
- File generated `WAProto` tidak boleh diedit manual. Regenerasi memakai
  `yarn gen:protobuf` dan `proto-extract/`.

### Trusted Contact (TC) Token

- Token TC disimpan di Auth State sebagai Signal key `tctoken`, termasuk entry
  index internal. Token dapat diterbitkan ulang saat device identity berubah.
- Jangan menghapus key `tctoken` saat logout ringan, reconnect, atau migrasi.
  Hapus hanya jika pengguna memang mengakhiri sesi dan melakukan pairing ulang.
- Error 463 biasanya berarti akun dibatasi atau token TC untuk kontak tidak ada;
  jangan langsung menganggap sesi rusak.

### `printQRInTerminal`

- `printQRInTerminal` sudah deprecated dan tidak lagi mencetak QR secara otomatis.
- Tangani event `connection.update` sendiri: tampilkan `qr`, tangani `connection`
  `open`/`close`, lalu baca `lastDisconnect.error` untuk keputusan reconnect.

### Perbaikan keamanan GHSA-qvv5-jq5g-4cgg

- Advisory ini menyentuh validasi **placeholder resend** dan **app-state sync**.
- Placeholder resend hanya diminta untuk pesan unavailable yang memenuhi filter
  tipe dan batas umur (maksimum 14 hari).
- Verifikasi MAC app-state tersedia melalui `appStateMacVerification` untuk
  snapshot/patch. Jangan mematikan validasi tambahan tanpa memahami konsekuensi
  integritas state.

### Migrasi Auth Store

Wrapper berikut tetap mengembalikan `{ state, saveCreds }`:

```javascript
import {
  closeAuthState,
  makeWASocket,
  useMongoDBAuthState,
  useNekoDBAuth,
  useRedisAuthState,
  useSQLiteAuthState
} from '@vanzzz/furina-baileys'

// Library memiliki koneksi: tutup dengan closeAuthState.
const sqliteAuth = await useSQLiteAuthState('./', {
  path: './furina-auth.db',
  table: 'furina_auth'
})

// Wrapper Redis dan MongoDB juga memiliki koneksi internal.
const redisAuth = await useRedisAuthState({
  url: 'redis://127.0.0.1:6379',
  table: 'furina:auth'
})
const mongoAuth = await useMongoDBAuthState({
  url: 'mongodb://127.0.0.1:27017',
  database: 'furina',
  table: 'auth'
})

// NekoDB meminjam instance milik caller; caller yang menutup koneksi.
// const db = new NekoDB({ host, username, password })
const nekoAuth = await useNekoDBAuth(db, 'my_session')

const sock = makeWASocket({ auth: sqliteAuth.state })
sock.ev.on('creds.update', sqliteAuth.saveCreds)

try {
  // ...jalankan bot...
} finally {
  await sock.end()
  await closeAuthState(sqliteAuth)
  await closeAuthState(redisAuth)
  await closeAuthState(mongoAuth)
  // Jangan panggil closeAuthState(nekoAuth); tutup db milik caller.
}
```

- `closeAuthState` hanya untuk wrapper yang memiliki koneksi. Wrapper borrowed
  (`useNekoDBAuth`, `makeAuthStateFromStore`) ditolak.
- Migrasi/restore bersifat **best-effort dan non-atomic** kecuali backend
  menyediakan jaminan lebih kuat. Hentikan writer, backup source dan destination,
  lalu lakukan cutover eksplisit.
- Jangan menganggap `sock.end()` menunggu `saveCreds` atau menutup Auth Store.
- Jangan memakai satu koleksi/tabel/folder bersama tanpa namespace yang jelas.

## Auth State wrapper

Wrapper `useSQLiteAuthState`, `useRedisAuthState`, dan `useMongoDBAuthState`
kembali ke bentuk historis:

```javascript
const auth = await useSQLiteAuthState('./')
const { state, saveCreds } = auth
```

`Object.keys(auth)` berisi `state` dan `saveCreds` saja. `close` **tidak** menjadi
field enumerable dan tidak muncul pada tipe return default. Untuk resource yang
dimiliki library, gunakan helper additive:

```javascript
const { closeAuthState } = require('@vanzzz/furina-baileys')

try {
  await saveCreds()
} finally {
  await closeAuthState(auth)
}
```

`closeAuthState` menunggu operasi get/set/save yang sudah admitted, menolak operasi
baru, dan menutup resource satu kali. Repeated/concurrent close berbagi Promise yang
sama. Helper ini menolak wrapper borrowed (`useNekoDBAuth`, `makeAuthStateFromStore`)
karena resource tersebut milik caller. Timeout bukan cancellation: jika driver
hang, close tetap pending dan resource tidak boleh dianggap sudah tertutup.

Kode lama yang hanya melakukan destructuring `{ state, saveCreds }`, membandingkan
`Object.keys`, atau mengganti fungsi wrapper dengan tipe return lama tetap valid.
Kode yang sebelumnya mengharapkan field `close` harus beralih ke `closeAuthState`.
Metadata `Record<keyof AuthStore, ...>` yang menghitung semua key perlu menambahkan
`compareAndSet`; implementasi adapter tidak wajib menyediakannya.

## SQLite compareAndSet

`createSQLiteAuthStore` tetap menyediakan optional `compareAndSet`. Hasilnya:

- `true`: conditional UPDATE/DELETE cocok dan diterapkan.
- `false`: kondisi tidak cocok dan tidak ada mutasi.
- Rejection: operasi gagal atau hasil tidak dapat dipastikan.

Driver structural yang mengembalikan `void` dari `run()` sekarang memakai
`SELECT changes()` untuk menentukan hasil. Jika driver tidak menyediakan hasil
`changes` yang dapat diandalkan, `compareAndSet` **tidak diekspos**; recovery
memakai fallback read-before-restore yang non-atomic dan membutuhkan akses
eksklusif. Driver async tidak didukung untuk CAS karena `changes()` harus dibaca
pada koneksi yang sama secara sinkron.

## Missing data dan storage error

Hanya data yang benar-benar tidak ada yang diperlakukan sebagai missing. ENOENT
pada file store, `null` pada record API, dan key yang tidak ditemukan tetap
menghasilkan absent. Permission/IO/timeout, JSON malformed, tipe record salah, dan
storage read failure diteruskan sebagai rejection. Credentials yang rusak tidak
diganti diam-diam dengan sesi baru.

Signal session read/deserialization failure juga diteruskan. Aplikasi harus
menangkap error tersebut dan tidak menghapus session atau memulai pairing ulang
hanya karena storage gagal dibaca.

## Migrasi dan restore

Error setelah mutation dapat berupa `Boom` 500 dengan `cause` original dan
`data.phase`, `rollbackAttempted`, `rollbackErrors`, `rollbackConflicts`,
`conditionalRecovery`, `progressErrors`, serta `destinationMayBePartial`. Error
sebelum mutation dapat berupa error driver asli atau validation `Boom` 400. Jangan
mengandalkan satu class error untuk semua tahap.

Recovery tetap **best-effort dan non-atomic** kecuali backend memberikan jaminan
yang lebih kuat. Fallback tanpa CAS memiliki TOCTOU; value-CAS bukan version-CAS
dan tidak mendeteksi ABA. Tidak ada durable journal, completion marker, atau
automatic crash resume. Hentikan writer, gunakan akses eksklusif/offline, simpan
source dan backup destination, lalu lakukan cutover eksplisit.

## Ownership

- Wrapper SQLite/Redis/MongoDB memiliki koneksi internal; tutup dengan
  `closeAuthState`.
- `useNekoDBAuth` dan `makeAuthStateFromStore` meminjam store/client; caller yang
  menutupnya.
- Raw SQLite/NekoDB tidak menutup client.
- Raw Mongo hanya menutup callback `close` yang diberikan caller.
- Raw Redis mempertahankan legacy `close → quit`; gunakan
  `{ ownership: 'borrowed' }` untuk client bersama.
- `sock.end()` tidak menunggu `saveCreds` atau menutup AuthStore milik aplikasi.

## Public export

`__setAuthModuleLoader` adalah test seam internal. Simbol ini tidak pernah menjadi
bagian package `1.6.0-furina` dan sekarang tidak lagi diekspor dari root barrel.
Akses internal tetap tersedia bagi unit test melalui modul
`src/Utils/auth/nekodb-auth.ts`. Jangan mengandalkannya sebagai API publik.

## Deklarasi TypeScript

`URLGenerationOptions.fetchOpts.headers` memakai type structural, bukan alias DOM
`HeadersInit`. Ini membuat deklarasi publik tetap dapat dikompilasi dengan `lib`
Node saja. Consumer yang mengirim objek `Headers` (DOM atau undici), `HeadersInit`,
array tuple, atau record header tetap diterima. Fixture eksternal dengan
`lib: ["ES2022"]` ver NodeNext lulus.

`@types/ws` dipindahkan dari `devDependencies` ke `dependencies`. Deklarasi
publik `WebSocketClient` mengacu pada type `ws`, sehingga consumer TypeScript
dengan install produksi membutuhkan type tersebut saat memeriksa `.d.ts`.
Perubahan ini memindahkan paket type yang sudah terpasang di repo dari scope dev
ke scope produksi; tidak ada dependency runtime atau driver DB baru.

## Verifikasi backend

Fase 13.8 memakai driver doubles untuk lifecycle, CAS, recovery, dan tipe publik.
Fase 13.12 memverifikasi SQLite native melalui `better-sqlite3`, termasuk
conditional write, fallback `SELECT changes()`, dan close wrapper. Redis,
MongoDB, dan NekoDB tetap **NOT RUN** tanpa instance test terisolasi; suite
MongoDB dan workflow integrasi sudah tersedia untuk environment yang
menyediakannya. Jangan menyebut backend tersebut production-verified hanya
karena test doubles lulus.

## PostgreSQL advisory lock

`usePostgreSQLAuthState` mendukung `lockSession`. Advisory lock key default
diturunkan secara deterministik dari `schema` + `table` dengan FNV-1a 64-bit yang
dikonversi ke signed bigint. Override dengan `advisoryLockKey`
(number, bigint, atau string). Lock ini **session-scoped** dan best-effort;
dapat mengoordinasikan session lain yang memakai database + key yang sama bila
lock dipegang pada koneksi yang sama. `pg.Pool` tidak mem-pin koneksi, jadi
gunakan `pg.Client` khusus atau koneksi yang di-pin untuk lock yang lebih dapat
diandalkan. Ini bukan distributed lock umum. `closeAuthState(auth)` melepas lock
pada client tersebut dan menutup resource yang dimiliki library.

## File session lock

`lockSession: true` pada `FileAuthOptions` memakai exclusive create (`wx`) dengan
token ownership (`pid:timestamp:random`) dan fsync. `releaseSessionLock` hanya
menghapus file jika token cocok, sehingga PID reuse tidak menghapus lock milik
proses lain. Stale reclaim hanya terjadi jika pid mati atau pid milik proses
yang sama. Lock ini tetap best-effort dan process/container-scoped; bukan mutex
global lintas instance.

### `keys.set` sequential dan fail-fast

`keys.set` kini sequential dan fail-fast. Partial write dapat terjadi jika gagal di tengah; caller harus melakukan retry. Perilaku ini tidak atomic lintas key.
