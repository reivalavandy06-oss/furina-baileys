# Changelog

## Unreleased — License clarification

### Changed
- **License clarified as MIT AND Apache-2.0**: original WhiskeySockets/Baileys code remains MIT (`LICENSE-MIT`), modifications and additions by Avandy are Apache-2.0 (`LICENSE`), package metadata updated to `MIT AND Apache-2.0`, and attribution requirements documented in `NOTICE.md`.

## 1.8.0-furina - 2026-12-30

Rilis stabil dari lini 1.8.0-furina (konsolidasi rc.1–rc.8). Detail lengkap tiap
perubahan ada di catatan rc.1–rc.8; berikut ringkasan utamanya.

### Changed
- **Stable promotion:** lini `1.8.0-furina` dipromosikan sebagai rilis stabil
  (Node.js >= 22.0.0, dual CJS/ESM, upstream Baileys `7.0.0-rc14` parity).
- WAProto dan versi WhatsApp Web `2.3000.1061142094` (setelah rc.8
  `1061047659`); konstanta runtime disinkronkan otomatis oleh workflow
  `Update WAProto` (`sync-runtime-version.mjs` + `check-version-sync.mjs`),
  field kustom fork dijaga `scripts/preserve-fork-proto-fields.mjs`.
- `ws` dinaikkan ke `8.23.4` (menutup advisory yang sama dengan rc.4
  `8.23.2`); lockfile di-regenerate dengan Yarn 4 repo.
- Workflow `Update WAProto` dan `Update WhatsApp Version` diperketat: draft PR,
  gate tsc/build sebelum PR, penjaga field proto, dan tidak force-delete branch.

### Added
- Product list thumbnail (`sendProductList` `headerImage`), business catalog
  read-only via GraphQL, group admin reports (API + UI), group suspension
  parsing, StickerAudio (Ogg Opus), dan backend Auth Store opsional
  (SQLite/Redis/MongoDB/NekoDB/PostgreSQL) dengan hardening-nya.

### Security
- Parity upstream 7.3.1 (3a–3d): redaksi log history notification dan sync
  action (secret → `[redacted]`), batas inflate history sync 256 MiB (Boom 413),
  hardening argumen ffmpeg thumbnail (`-nostdin`, protocol/format whitelist,
  timeout 60s + SIGKILL), dan otorisasi retry-resend (penerima tercatat /
  anggota grup); PN-vs-LID same-digits N/A karena fork tidak memproses group
  history bundle.
- Backport keamanan sebelumnya: AES-GCM tag length, TOKEN_MAP prototype lookup,
  BufferJSON reviver strict, encryptedStream `maxContentLength`, verifikasi
  noise certificate + `Curve.verify`, validasi MAC trailer media download,
  isolasi stanza handler, link preview public-only + validasi redirect, dan
  hardening CodeQL (URL gambar hosted, parser fenced/rich message, reporting
  token).
- Auth Store: lock/session hardening, `safeAuthFileName`, izin SQLite 0600,
  prefix Redis, owner-mark NekoDB, lifecycle PostgreSQL.

### Fixed
- Batch Phase 14: `pendingChatUpdates` cap 10.000, fanout SKDM grup tidak
  menyertakan perangkat pengirim yang persis, `errorCode` retry diteruskan ke
  pembuatan ulang sesi + cooldown MAC 5 menit.
- Backport sepanjang rc.1–rc.8: pairing code lifecycle, status reaction/like,
  retry resend per-device + patch hook, receipt/version timeout, socket
  lifecycle, groups/communities/newsletter, history sync privacy, media ranged
  download, header normalization, dan `requestLocation` message.

### Known limitations
- Live test yang belum dijalankan (NOT RUN): `suspended=true`, keep-alive
  failure, retry live paksa, communities/status@broadcast di luar status
  reaction.
- Advisory dev-only Dependabot (domutils/css-what via cheerio/link-preview-js)
  masih terbuka; CodeQL warnings ditunda.
- Sebagian backport upstream masih deferred (mis. placeholder resend guard,
  media readers, interactive/CTA); lihat catatan rc sebelumnya.

## 1.8.0-furina-rc.8 - 2026-12-30

### Changed
- WAProto dan versi WhatsApp Web diselaraskan ke `2.3000.1061047659`; konstanta
  runtime `src/Defaults/index.ts` dan `src/Utils/generics.ts` kini disinkronkan
  otomatis oleh workflow `Update WAProto` lewat `scripts/sync-runtime-version.mjs`
  dan dijaga `scripts/check-version-sync.mjs`; field kustom fork tetap dijaga
  `scripts/preserve-fork-proto-fields.mjs`.

### Security
- Log `got history notification` hanya mencetak metadata chunk
  (syncType/chunkOrder/progress/fileLength/peerDataRequestSessionId) tanpa media
  key atau inline payload. Log sync action me-redaksi
  `chatLockSettings.secretCode`, `sharedDeviceSecretAction`,
  `hatchCvmSecretAction`, `wasaRootSecretAction`, dan `nctSaltSyncAction`
  menjadi `[redacted]`; secret action tidak lagi di-debug mentah.
- Inflate history sync dibatasi 256 MiB baik di jalur streaming maupun inline
  payload (Boom 413 saat melewati batas).
- Argumen ffmpeg thumbnail dibatasi: `-nostdin`, `-protocol_whitelist`
  (`file` untuk path lokal, `http,https,tcp,tls` untuk link),
  `-format_whitelist` upstream, input `file:`, timeout 60 detik + SIGKILL.
- Otorisasi retry-resend: penerima per pesan grup/status/reaksi dicatat
  (LRU 1024) dan hanya akun sendiri, penerima terdaftar, atau anggota grup
  saat ini yang boleh meminta kirim ulang; retry dari non-penerima diabaikan
  sebelum injeksi sesi atau penghapusan sender key.
- PN-vs-LID same-digits (7.3.1): tidak berlaku — fork tidak memproses group
  history bundle.

### Fixed
- Event buffer: `pendingChatUpdates` dibatasi 10.000 entri (evict tertua) agar
  memori tidak tumbuh tanpa batas.
- Group sender-key fanout: perangkat pengirim yang persis tidak lagi ikut
  menerima SKDM (paritas upstream 7.3.1; menghindari enkripsi ganda/479).
- Retry: `errorCode` pada retry receipt diteruskan ke keputusan pembuatan ulang
  sesi (`parseRetryErrorCode`; Bad MAC menjadi `SignalErrorBadMac`) ditambah
  cooldown MAC 5 menit (LRU 10.000 entri).

## 1.8.0-furina-rc.7 - 2026-12-29

### Changed
- WAProto dan versi WhatsApp Web diselaraskan ke `2.3000.1060924617`
  (regenerate proto dari upstream; field kustom fork tetap dijaga oleh
  `scripts/preserve-fork-proto-fields.mjs`: MediaKeyDomain, LIDMigrationMapping*,
  StickerAudio, RequestLocationMessage, pollResultSnapshotMessageV3, alias
  REASONING_MODE, serta field audio sticker).
- `src/Defaults/index.ts` dan `src/Utils/generics.ts` disinkronkan ke
  `2.3000.1060924617` agar sama dengan `src/Defaults/baileys-version.json`
  dan proto yang dipakai.

### CI
- Workflow `Update WAProto` diperketat: penjaga fail-closed
  `scripts/preserve-fork-proto-fields.mjs`, gate tsc ESM/CJS + build + test
  WAProto sebelum PR, PR dibuat sebagai draft (`peter-evans/create-pull-request`
  v8.1.4), dan Node 22 dipakai di workflow terjadwal.
- Workflow `Update WhatsApp Version` diperketat: PR draft, tidak lagi
  force-delete branch `update-version/stable`, dan gate tsc/build dijalankan
  sebelum PR.
- Rekonsiliasi `master` ↔ `feat/waproto-sticker-audio-schema` setelah rilis
  rc.6; tidak ada perubahan API publik.

## 1.8.0-furina-rc.6 - 2026-12-29

### Added
- Product list thumbnail (live test 2026-12-26): `sendProductList` menerima
  `headerImage?: { productId?: string; jpegThumbnail?: Buffer | Uint8Array }` dan
  mengirim `listMessage.productListInfo.headerImage`; `productId` default ke
  produk pertama, `jpegThumbnail` diteruskan sebagai `Uint8Array`. Live test
  WA Business: tanpa `headerImage` bubble hanya menampilkan jumlah item, dengan
  `headerImage` thumbnail tampil. Live test 2026-12-28 (nomor kedua
  non-business, katalog bisnis lain via GraphQL read-only): productId asli
  menampilkan kartu produk lengkap; `headerImage` dengan thumbnail placeholder
  maupun gambar katalog asli sama-sama tampil di bubble.
- Business catalog (backport read-only dari upstream `4f1b4003a8` + token flow
  `25713f1d64`): `getCatalog` kini memakai GraphQL HTTP — katalog sendiri ke
  `graph.facebook.com/graphql` (`CATALOG_FETCH_OWN`, token ad-account via
  nonce `fb:thrift_iq` smax 118/104, retry sekali saat token auth error) dan
  katalog bisnis lain ke `graph.whatsapp.com/graphql/catalog` (`CATALOG`, token
  konstan). `QueryIds.CATALOG`/`CATALOG_FETCH_OWN` ditambahkan; legacy IQ
  `w:biz:catalog` tidak lagi dijawab server. `getCollections`, order, dan
  writes tetap di luar scope.
- Group admin reports (backport upstream #3132): `groupAllowAdminReports`,
  `groupFetchAdminReports`, `groupReportMessageToAdmins`,
  `GroupMetadata.allowAdminReports`, tipe `GroupAdminReport` +
  `extractGroupAdminReports`, dan notifikasi `allow_admin_reports`/
  `not_allow_admin_reports` memancarkan `groups.update` dengan actor terbaru.
  Unit test lulus; live API-level 2026-12-28 PASS (`groupAllowAdminReports`
  true/false + `groups.update`/metadata, `groupFetchAdminReports` 0→1 setelah
  `groupReportMessageToAdmins`); UI report dari HP 2026-12-28 PASS (long-press
  pesan → "Kirim untuk ditinjau admin" → OKE, pesan tampil abu-abu).
- Group suspension (backport upstream #3194): `GroupMetadata.suspended?` diisi
  `extractGroupMetadata` dari `<suspended/>`; notifikasi `suspended`/`unsuspended`
  memancarkan `groups.update` tanpa system message; merge `groups.update` di
  event-buffer memakai update terbaru, actor `author`/`authorPn`/`authorUsername`
  mengikuti update terbaru, dan `desc: undefined` dipertahankan. Unit test lulus;
  parsing field grup via `groupFetchAllParticipating` (31 grup,
  `addressingMode=lid`, `allowAdminReports=false`, `suspended=false`) PASS;
  skenario `suspended=true` live NOT RUN.

### Security
- AES-GCM decrypt menolak ciphertext lebih pendek dari tag 16 byte dan memakai
  `authTagLength` 16 byte (backport upstream 7.0.3 / #3234).
- `TOKEN_MAP` memakai null-prototype dan lookup own-property untuk mencegah
  prototype lookup di encoder WABinary (backport upstream 7.1.2 / #3215).
- `BufferJSON.reviver` hanya menerima objek dengan key numerik berurutan 0..N
  dan nilai integer byte 0..255 (backport upstream 7.1.2 / #3216).
- `encryptedStream` tidak lagi double-count `data.length` pada pengecekan
  `maxContentLength` (backport upstream 7.2.0 / #3214).
- `uploadingNecessaryImages` memvalidasi URL gambar hosted memakai `new URL()`:
  wajib HTTPS dan hostname `whatsapp.net` atau `*.whatsapp.net`; substring
  spoofing seperti `https://evil.com/x.whatsapp.net` tidak lagi melewati upload
  (CodeQL hardening).
- Parser fenced code rich message memakai parsing linear; regex polynomial
  dihapus dan baris fence invalid tidak lagi menyebabkan infinite loop; fence
  valid dengan/tanpa bahasa tetap didukung (CodeQL hardening).
- Parser reporting token membatasi recursion depth 100, menolak tag/field number
  di luar uint32 atau field < 1, memeriksa panjang field dengan aman, dan decoder
  varint unsigned maksimal 10 byte (`getReportingTokenContent` diekspor secara
  additive untuk test/verifikasi; backport upstream #3208).

### Fixed
- Newsletter (backport upstream #3292): metadata dibaca dari field top-level reply
  `XWA2Newsletter` (name/description/invite/picture/mute_state/creation_time/
  subscribers/verification) sambil menyimpan raw reply; channel link diterima
  sebagai invite key; `NewsletterMetadata` diperluas dengan `state`,
  `viewer_metadata`, dan field thread metadata; `newsletterFetchMessages`
  meminta post via `<messages type="jid">` ke `S_WHATSAPP_NET` dan update via
  `<message_updates since>` ke channel, mendukung `before`, serta menolak `since`
  tanpa cursor atau kedua cursor sekaligus. Unit test lulus; live test 2026-12-26
  (read-only): `newsletterMetadata` via invite-link dan jid + `newsletterFetchMessages`
  5 item PASS; follow/send tidak diuji.
- Communities (backport upstream #3319): `communityLeave` memakai
  `<linked_groups parent_group_jid>`; promote/demote dibungkus `<admin>` dan
  participant membawa `phoneNumber`; `communityAcceptInvite` membaca jid dari
  `<group>` atau `<membership_approval_request>`; join approval mode memakai
  `<group_join>`; `extractCommunityMetadata` membaca `default_sub_group`, field
  participant `lid`/`phoneNumber`/`username`, dan `addressing_mode` dari atribut
  (enum LID/PN). Unit test lulus; live WhatsApp NOT RUN.
- Status/group revoke & reaction keys (backport upstream #3278 + gap #3277):
  reaction removal (text kosong) membawa `edit="7"`; revoke di status@broadcast
  dan group mengisi `protocolMessage.key.remoteJid` serta participant ter-normalisasi
  (LID/PN sendiri untuk revoke milik sendiri); admin delete memakai `jid` bila key
  tidak punya `remoteJid`; key react/delete group/status mengisi `remoteJid` dan
  menormalisasi participant tanpa memutasi objek caller; node SKDM status tidak
  lagi membawa `mediatype`/`native_flow_name`/`decrypt-fail`. Custom
  `resolveStatusAddressing` fork dipertahankan; audience rewrite upstream #3277
  tidak diport karena sudah tercakup. Unit test lulus; live WhatsApp NOT RUN.
- Retry sessions (backport upstream #3305): session id retry di-resolve ke LID
  kanonik setelah lookup session, base-key check tetap jalan tanpa
  `messageRetryManager` (fallback LRU), offline retry key-bundle dilewati bila
  tidak ada sesi lokal atau registrationId mismatch (sesi lama dihapus), dan
  fallback base-key dibersihkan saat socket end. Unit test lulus; live WhatsApp
  NOT RUN.
- Receipts (backport upstream #3304): `handleReceipt` memakai `senderJid` dan
  deteksi LID/hosted-LID; receipt own-device untuk `status@broadcast` tetap
  memakai `from` dan mengikuti `shouldIgnoreJid`.
- Version fetch (backport upstream #3266): `fetchLatestBaileysVersion` dan
  `fetchLatestWaWebVersion` memakai timeout `AbortSignal` 10 detik dan menghormati
  `options.signal`. Unit test lulus; live WhatsApp NOT RUN.
- Groups (backport upstream #3320): `groupFetchAllParticipating` mengenali
  grup `truncated` dan mengambil ulang per batch 50.000 peserta
  (`get_participating_groups_paginated`), `groupAcceptInvite` menerima
  `membership_approval_request`, `groupRevokeInviteV4` memeriksa error peserta,
  dan `descTime`/`subjectTime`/`creation` opsional.
- Group invite (backport upstream #3314): `groupInvite` mendukung `groupType`
  dan `jpegThumbnail` (bytes/base64), fetch foto profil grup best-effort dan
  error-nya tidak menggagalkan kirim. Unit test lulus; live WhatsApp NOT RUN.
- Socket lifecycle (backport upstream #3310, #3316, #3317, #3272): jawab
  `urn:xmpp:ping` dari server dengan iq result; `close()` WebSocket dibatasi
  grace 2 detik lalu `terminate()` (idempotent, timer unref); event buffer
  di-flush saat `end()`; refresh reachout timelock saat ack 463 dengan cooldown
  60 detik dan tidak melaporkan `reachoutTimeLock` untuk jawaban kosong. Unit
  test lulus; live WhatsApp NOT RUN.
- Messages/media (backport upstream #3308, #3307, #3303, #3322): video note
  dianggap media dan cache media mereset field milik pesan (caption, context,
  viewOnce, ptt, gif, backgroundArgb); dokumen mendukung `title`,
  `jpegThumbnail`, `pageCount`; `quoted` tanpa `key` ditolak Boom 400 dan
  `quoted` tanpa konten mengirim tanpa quote dengan warning logger. Unit test
  lulus; live WhatsApp NOT RUN.
- History sync peer request privacy (backport upstream #2853): stanza PDO
  `HISTORY_SYNC_ON_DEMAND` membawa atribut `privacy_sensitive="1"`; PDO lain
  tidak. Unit test lulus; live WhatsApp NOT RUN.
- Retry budget hardening (backport upstream #3107 + #3149 + #3084): counter retry
  memakai fallback participant (`remoteJid`/`from`), restore count durable dari
  `msgRetryCounterCache` sebelum increment, counter exhausted tidak dihapus,
  retry request memakai count hasil increment, dan budget resend di-charge sekali
  per id yang diterima (helper `incrementRetryAndGet` di bawah lock). Unit test
  lulus; live behavior NOT RUN.
- Ack fallback saat delivery receipt gagal (backport upstream #3143): pesan tetap
  di-emit, ack dikirim bila socket masih terbuka, history sync receipt gagal
  tidak menggagalkan pesan, dan nack dilewati saat koneksi tertutup. Unit test
  lulus; live WhatsApp NOT RUN.
- Event buffer reliability (backport upstream #3168 + #3152): contact update
  digabung di bawah history contact/upsert tanpa menimpa snapshot; update chat
  initial-sync diantrikan per chat lintas flush, di-replay berurutan, update lebih
  baru menimpa field lama, timestamp Long dibandingkan via `toNumber`, dan antrian
  dihapus untuk chat yang di-delete. Unit test lulus; live WhatsApp NOT RUN.
- QR/routing polish (backport upstream #3137 + #3250): `routingInfo` hanya
  diterapkan ke endpoint default `wss://web.whatsapp.com/ws/chat` tanpa memutasi
  input URL; timer QR dipasang sebelum event `qr` agar listener penutup socket
  membersihkan timer. Unit test lulus; live WhatsApp NOT RUN.
- Presence on connect (backport upstream #3195): `<presence type="available"/
  "unavailable">` tetap dikirim walau `me.name` belum diketahui, `name` hanya
  dilampirkan bila ada. Unit test lulus; verifikasi UI live NOT RUN.
- `requestPairingCode` menyelesaikan lifecycle pairing code (backport upstream
  `fa33f59699` #3104 + `6b5b9b0d8b` #3016): handshake reconnect memilih
  registration node selama pairing pending (`pairingCode` ada tanpa `account`/
  `signalIdentities`), notifikasi `link_code_companion_reg` hanya diproses pada
  stage `primary_hello` (reference-only tetap di-ack), nonce
  `link_code_pairing_nonce` dikirim 1 byte nol, `companion_hello` menunggu reply
  IQ (`query`) dan mengembalikan `me`/`pairingCode` sementara bila ditolak, serta
  `generatePairingKey` memakai kode lokal. Test `pairing-code.test.ts` 8/8 lulus
  (4 gagal tanpa fix). Live test 2026-12-25: pairing code berhasil tersambung
  ke akun uji nomor kedua, DM teks, `requestLocation`, `sendList`
  `SINGLE_SELECT`, dan teks setelah idle 150 detik diterima; device test
  di-logout.
- Handler socket menangani dan meng-ack stanza `<status>` melalui `handleMessage`
  agar stanza status tidak menahan backlog offline (backport upstream 7.0.2 /
  #2958). Test unit/socket harness lulus 3/3; live WhatsApp NOT RUN.
- Keep-alive ping sekarang wajib mendapat reply; timeout/write failure menutup
  koneksi dengan `connectionLost`, reply IQ error tetap dianggap hidup, grace
  5 detik ditambahkan, dan generation guard mencegah close ganda (backport
  upstream #3146). Unit test lulus; live WhatsApp NOT RUN.
- `sendProductList` mengirim node `<biz><list type="product_list" v="2"/></biz>`;
  `sendList` sekarang mengirim `listMessage` `SINGLE_SELECT` dengan sections/rows
  dan node biz yang sama, bukan native_flow `single_select`. `FurinaRow.header`
  tidak ada di `ListMessage.Row` sehingga diabaikan di wire; live test 2026-12-25:
  tombol `Buka menu` dan rows tampil, pilihan row terkirim balik.
- `requestLocation` didukung di `generateWAMessageContent`: branch
  `hasNonNullishProperty(message, 'requestLocation')` mengisi
  `requestLocationMessage` (backport upstream #3175 / `8f3acd03`), dengan tipe
  `RequestLocation` di `AnyRegularMessageContent`. Proto sync targeted: field
  136 `Message.requestLocationMessage` + nested `RequestLocationMessage`
  (`contextInfo=1`) pada `WAProto.proto` (versi tetap `2.3000.1058448691`),
  diregenerasi dengan `protobufjs-cli ^2.7.1` + regex `fix-imports` CLI 2;
  unit test lulus; live test 2026-12-25: bubble permintaan lokasi muncul di
  chat penerima.
- `shouldIgnoreJid` sekarang juga dievaluasi untuk stanza `message` di fast-path
  `processNode` (sebelumnya hanya `receipt`): perhitungan sender memakai
  `isLidUser`/`isHostedLidUser`, pesan `category="peer"` dari akun sendiri tidak
  di-drop (PDO recovery), pesan own-device 1:1/retry dievaluasi terhadap
  `recipient` (kecuali Meta AI), dan retry resend grup tetap diproses; plain ack
  untuk JID ignored tidak berubah (backport upstream #3145). Unit test lulus;
  live WhatsApp NOT RUN.
- Offline node processor mereset `isProcessing` di blok `finally` sehingga
  `yieldToEventLoop` reject atau `isWsOpen` throw tidak membuat queue macet, dan
  throw sinkron dari handler dilaporkan via `onUnexpectedError` (backport upstream
  #3148). Unit test lulus; live WhatsApp NOT RUN.
- `sendButton` dengan tepat satu button `list` sekarang dirouting ke `sendList`
  (`listMessage` `SINGLE_SELECT` + node `<biz><list type="product_list" v="2"/></biz>`);
  `list` yang dicampur tipe button lain, header media, atau `viewOnce` ditolak
  dengan error jelas. `MessageBuilder.addButton({ type: 'list' })` (termasuk kartu
  carousel) deprecated dengan warning `console.warn` yang mengarah ke `sendList`;
  perilaku legacy `single_select` dipertahankan. Live WhatsApp NOT RUN.
- `readInt` WABinary mengembalikan nilai unsigned 32-bit (`>>> 0`) sehingga nilai
  di atas 2^31 tidak menjadi negatif (backport upstream #3201).
- Encoder JID hanya memakai JID_PAIR/AD_JID jika hasil decode round-trip identik
  dengan string asli; string non-lossless fallback ke raw string (backport
  upstream #3206).
- `generateRegistrationId` memilih integer 1..16380 dengan `randomInt`, bukan
  bitmask 0..16383; nilai 0 dan 14-bit overflow tidak lagi muncul (backport
  upstream #3204).
- Retry resend sekarang hanya dikirim ke device peminta, termasuk primary/device 0;
  `participant.count` memakai `retryCount`; ack retry receipt dan ignored-JID
  memakai plain ack; `assertSessions` dijalankan tanpa `force` setelah stale
  session dihapus. Group sender-key memory di-forget per device (PN/LID + device
  match) dengan fallback reset seluruh group bila mapping tidak tersedia
  (backport upstream #3237). Live WhatsApp NOT RUN; hosted LID mapping belum
  diuji live.
- `patchForRecipients` menormalisasi dua bentuk hasil `patchMessageBeforeSending`
  (`{...message, recipientJid}` dan legacy `{recipientJid, message}`) serta dipakai
  oleh `createParticipantNodes` dan retry resend. Retry sekarang menjalankan hook;
  own-device pairwise memakai `meMsg`/DSM + `messageContextInfo`; hook tanpa
  message untuk device peminta menolak dengan Boom 400; SKDM hanya ditambahkan
  untuk non-pairwise. Penambahan requester ke fan-out dihapus sehingga retry
  dienkripsi sekali (termasuk fix upstream `9e02804ba5`, menghindari 479).
  Live WhatsApp NOT RUN.
- `getAudioWaveform` memanggil `decoder(new Uint8Array(audioData))` agar Buffer
  view dari pool Node tidak membaca byte sebelum audio (backport upstream #3233);
  dukungan `channelData` v2/v3 sudah ada sebelumnya. Unit test regresi lulus;
  live WhatsApp NOT RUN.
- Request headers dinormalisasi lewat helper `toHeaderRecord`/`headersForRedirect`
  (backport upstream #3238): semua bentuk `HeadersInit` diterima di download
  media, upload media, dan `WebSocketClient`; `Origin`/`Range`/`Content-Type`
  di-set via `Headers` sehingga nama lowercase tidak duplikat; `Content-Length`
  dihapus dari upload; redirect upload lintas origin menghapus `Authorization`,
  `Cookie`, dan `Proxy-Authorization`. `link-preview.ts` custom (SSRF fetcher +
  header allowlist) dan logika MAC/range custom tidak diubah. Unit test lulus;
  live WhatsApp NOT RUN.
- Ranged downloads (backport upstream #3108): `startByte` tanpa `endByte` tidak
  lagi memotong hasil ke `NaN`/batas salah; chunk pertama lebih pendek dari
  16 byte menunggu IV lengkap sebelum decipher. Logika MAC/range custom lain
  tidak berubah. Unit test 6 kasus range/pieceSize lulus; live WhatsApp NOT RUN.

- Status reaction (backport upstream #3150 / `64e06c65d0`): reaksi/like ke
  `status@broadcast` dikirim pairwise langsung ke poster status dan perangkat
  sendiri (fanout `GROUP_DIRECT`, `<enc type="skmsg">` kosong, meta
  `content_type="add_on"`) alih-alih sender-key broadcast; target di-resolve
  PN→LID bila mapping ada, `assertSessions` best-effort, dan
  `createParticipantNodes` menerima mode `optional`. Live test 2026-12-28
  (nomor kedua, pairing code): reaction ❤️ ke status pemilik nomor utama tampil
  di viewer list; sebelum fix server menolak `smax-invalid (479)`. Reaction
  removal (text kosong) live PASS 2026-12-28: emoji reaksi hilang dari viewer
  list. `adb36b9f` (`decrypt-fail: hide` pada retry enc) belum di-port.

### Changed
- buildButtonNodes() jalur umum selalu memakai interactive native_flow
  v9 mixed untuk semua flow standar, selaras Baileys 7.3.0; jalur v2
  named flow dihapus dari jalur umum. Cabang review_and_pay, SPECIAL_V2,
  payment_info, dan node bot khusus tidak berubah.
- `KeyedMutex` mendapat metode `exclusive(task)` (backport upstream #3058):
  menunggu semua task keyed yang sudah masuk lalu menahan task keyed baru sampai
  selesai; `mutex(key, task)` tetap kompatibel dan `makeMutex` tidak berubah.
  Overload unkeyed/deprecation warning upstream tidak di-port. Unit test lulus.
- Peer `mongodb` dinaikkan ke `^6.0.0 || ^7.0.0` setelah integration Atlas
  nyata dengan driver 7.10.1 dan namespace default `fuit` (37 byte) lulus 7/7.
  Redis: client `redis@6.4.0` lulus integration 7/7 terhadap Redis server 8.0.2
  lokal; peer `redis` diperluas ke `^5.0.0 || ^6.0.0`. Server Redis 6 belum
  diuji terpisah.

### Documentation
- docs/message-builder.md diperbarui: tombol standar hanya mengirim node
  biz, bukan node bot.
- Catat batas backport selektif: sinkronisasi upstream tetap selektif dan
  basis tetap `v7.0.0-rc14`, bukan full-sync Baileys 7.3.0. `requestLocation`
  (upstream #3175) sekarang didukung lewat proto sync targeted (`requestLocationMessage`
  field 136 + nested `RequestLocationMessage`) dan `protobufjs-cli ^2.7.1`
  (lihat Fixed). Masih ditunda: `requestLocationUpdateMessage` (field 138),
  full proto sync PR #7 (breaking; di-revert di master), serta item seperti
  cta_copy/interactive 7.2.0 dan LID/protocol. Jalur list legacy sudah
  ditangani: `sendButton` single list dirouting ke `sendList`, dan
  `MessageBuilder.addButton({ type: 'list' })` deprecated (lihat Fixed).
- docs/message-builder.md: contoh product-list memakai `sendProductList`;
  dokumentasi `sendList`/`listMessage`, routing `sendButton` single list + larangan
  mixed/media/viewOnce, catatan `single_select` lama (iPhone hidden/Web minta buka
  HP), dan deprecation `MessageBuilder.addButton({ type: 'list' })`.
- Retry requester (#3237) inti + P12 patch hook sudah di-port (lihat Fixed);
  `patchInteractiveMessageForDevice` (helper interactive upstream belum ada),
  label fields/chat-utils, dan docs `.mdx` upstream di-defer.

### Verification
- Live test 2026-12-26 pada tip `a82239f6` (nomor kedua, perangkat ditautkan
  lewat pairing code): DM teks, `requestLocation`, `sendList` `SINGLE_SELECT`,
  media JPEG, dan teks setelah idle 150 detik PASS. Group: create, teks, react,
  revoke PASS dengan catatan operasional: perangkat harus tetap online setelah
  kirim agar SKDM/retry terlayani; bila proses keluar terlalu cepat, penerima
  dapat sementara melihat "menunggu pesan ini" sampai perangkat reconnect.
  Newsletter #3292 read-only PASS (metadata invite-link/jid, fetch 5 item).
  NOT RUN: status@broadcast, communities, UI group admin reports, UI presence
  linked-device, keep-alive failure, retry live paksa, serta thumbnail
  `sendProductList` dengan gambar katalog asli (masih unresolved). Follow-up
  live test 2026-12-28 (tip `ec224238`) menutup sebagian item; lihat bagian
  Verification di 1.8.0-furina-rc.6.

- Live test 2026-12-28 pada tip `ec224238` (nomor kedua via pairing code):
  status reaction ❤️ PASS (lihat Fixed), reaction removal PASS (emoji hilang
  dari viewer list). `groupAllowAdminReports(true/false)` memancarkan
  `groups.update` + metadata dan `groupFetchAdminReports` berubah 0 → 1
  setelah `groupReportMessageToAdmins` (API-level PASS); UI report dari HP
  PASS 2026-12-28 (long-press pesan → "Kirim untuk ditinjau admin" → OKE,
  pesan tampil abu-abu, `groupFetchAdminReports` mengembalikan 1 entri).
  `groupFetchAllParticipating`
  membaca 31 grup dengan `addressingMode=lid`, `allowAdminReports=false`, dan
  `suspended=false` (skenario `suspended=true` NOT RUN). Presence: `available`
  yang dikirim saat connect sempat belum terlihat di header chat; setelah kirim
  ulang `sendPresenceUpdate('available')` ~40 detik setelah connect, perangkat
  tertaut tampil `online` (PASS dengan catatan timing; penyebab belum
  dipastikan). `sendProductList` dari akun non-business dengan productId dari
  katalog bisnis lain (GraphQL read-only) menampilkan kartu produk lengkap;
  `headerImage` dengan thumbnail placeholder maupun gambar katalog asli
  keduanya tampil di bubble. NOT RUN: keep-alive failure, retry live paksa,
  `suspended=true`, communities/status@broadcast di luar status reaction.

## 1.8.0-furina-rc.5 - 2026-12-18

### Security
- Noise certificate chain diverifikasi penuh (intermediate dan leaf issuer/signature) dan leaf key diikat ke server static key; detail sertifikat malformed ditolak Boom 400.
- `Curve.verify` sekarang mengembalikan hasil verifikasi signature sehingga signature invalid ditolak.
- Retry receipt tidak lagi mengirim ulang pesan yang diterima. Cache retry sekarang hanya berisi pesan yang dikirim device ini. Konsumen yang mengimplementasikan `getMessage` harus hanya mengembalikan pesan milik akun sendiri.
- Media download: host HTTPS `*.whatsapp.net` dan `directPath` divalidasi; MAC trailer 10-byte diverifikasi untuk full download (range download tidak dapat diverifikasi) dan media truncated/tampered ditolak; error stream diteruskan ke caller melalui `pipeline` dan request signal diteruskan ke `fetch`.
- Stanza handler diisolasi agar satu listener async gagal tidak mematikan socket; empty chatstate dijaga dan decode error tetap fatal.
- Link preview memakai fetcher public-only untuk halaman dan thumbnail, redirect tervalidasi, header credential dibatasi ke origin awal, dan thumbnail memakai fetcher aman dengan bytes diteruskan ke media preparation.
- `proxyUrl` pada link preview ditolak eksplisit dengan Boom 400, tidak lagi diabaikan diam-diam.
- Sender key group id divalidasi (group/broadcast JID well-formed) sebelum menyentuh auth store.
- libsignal 6.0.1 menutup logging session key material ke stdout.
- Catat batas: redis 6 dan mongodb 7 belum diuji live; peer range keduanya belum dinaikkan. libsignal 7 belum dipakai dan sinkronisasi upstream 7.2.3 belum dilakukan.

### Changed
- jimp 2 didukung (peer `^1.6.1 || ^2.3.1`); `extractImageThumb` menerima kedua bentuk runtime export Jimp.
- audio-decode 3 didukung (`channelData` plain object v3 dan AudioBuffer v2 `getChannelData()`), peer `^2.1.3 || ^3.12.0`.
- Redis client options eksplisit: `RESP: 2` dan `commandOptions.timeout: 30_000` untuk mempertahankan perilaku protocol dan tidak mewarisi default redis 6; peer `redis` tetap `^5.0.0`.
- better-sqlite3 peer diselaraskan ke `^13.2.0` setelah integrasi native 13.2.0 terverifikasi; `link-preview-js` dinaikkan ke 6.0.1 (peer `^6.0.1`).
- Major tooling: p-queue 10, ESLint 10, Prettier 3.10.3, @types/node 22, protobufjs 8, music-metadata 13, @hapi/boom 10.
- Sound sticker `{ sticker, sound }` hanya menerima Ogg Opus; MP4/M4A ditolak Boom 400 sebelum upload. Playback MP4/M4A tidak didukung.
- Test timeout global 30 detik; timeout test fsync/integration disesuaikan dan fixture conformance auth memakai `os.tmpdir()`.

### Documentation
- StickerAudio wire/implementation verification, termasuk batas playback Ogg vs MP4/M4A, hasil user-reported, receipt/stanza yang belum tertangkap, dan error session `Bad MAC` yang masih terbuka.
- Aturan impact analysis ditambahkan di `AGENTS.md`.

## 1.8.0-furina-rc.4 - 2026-12-15

### Added
- StickerAudio (experimental): schema WAProto, receive normalization, dan send `{ sticker, sound }` dengan batas 1 MB / 30 detik.
- Dukungan `isAnimated` otomatis untuk sticker.

### Changed
- Sound sticker `{ sticker, sound }` sekarang hanya menerima Ogg Opus. MP4/M4A ditolak dengan Boom 400 sebelum upload karena playback gagal di client target, meskipun payload dan download valid. Batas 1 MB dan 30 detik tidak berubah.
- Dev dependency resolutions diperbarui (cross-spawn, minimatch, glob, node-gyp, tar, dan refresh minor/patch terkait).

### Fixed
- Default WhatsApp Web version dinaikkan ke `2.3000.1058448691` setelah versi lama ditolak `405`.
- `ws` dinaikkan ke `8.23.2` untuk GHSA-37g9-w4hg-h9qr.

### Security
- Production dependency audit bersih.
- Dev advisory turun 34 -> 4; sisa `css-what` (3, dev-only) dan deprecation `eslint` (1). Ini bukan klaim bahwa semua CVE sudah fixed.

### Documentation
- StickerAudio wire/implementation verification, termasuk batas playback Ogg vs MP4/M4A, group user-reported OK, receipt/stanza yang belum tertangkap, dan `Bad MAC` session warning yang masih terbuka.
- Aturan impact analysis di AGENTS.md.

## 1.8.0-furina-rc.3 - 2026-12-03

### Security
- NekoDB: owner-mark scoping pada read/update/delete; dokumen asing dengan `k` yang sama diabaikan.
- PostgreSQL: seluruh inisialisasi dibungkus cleanup; owned client ditutup dan advisory lock dilepas saat lock/autoCreate/creds gagal; cleanup error di-aggregate tanpa menimpa error asli.
- Redis: prefix kosong/non-string ditolak; glob prefix di-escape; `keys()`/`clear()` hanya menyentuh literal prefix; `clear()` memakai `SCAN` + batch dan borrowed close tetap no-op.
- SQLite: file DB/WAL/SHM yang ada saat init di-`chmod 0600` pada POSIX; `:memory:` dan URI `file:` dilewati.
- File auth: session lock diambil sebelum sweep `.tmp`/prune quarantine dan dilepas saat startup gagal.
- `safeAuthFileName`: `/`, `\`, `:`, dan exact `.`/`..` disanitasi untuk mencegah path traversal.

### Fixed
- File creds: save pertama tanpa `.bak` valid membuat `.bak` tervalidasi; primary hilang dengan `.bak` valid dipulihkan; `.bak` invalid saat primary hilang menjadi error, bukan sesi baru; primary valid dengan `.bak` hilang/invalid diperbaiki dari primary tanpa menimpa `.bak` valid.
- File store: `remove()` hanya mengembalikan `false` untuk ENOENT; error filesystem lain diteruskan.
- PostgreSQL: `schema` sekarang dipakai untuk query dan `autoCreate`; `table` harus unqualified jika `schema` diisi; identifier error memakai pesan PostgreSQL yang benar.
- File session lock: `releaseSessionLock` mencocokkan baris `pid`/`token` secara exact, bukan substring.

### Changed
- Redis prefix kosong kini ditolak dengan Boom 400.
- PostgreSQL `schema`/`table` qualification kini memengaruhi query dan `autoCreate`, bukan hanya advisory lock key.
- Key file dengan backslash atau exact `.`/`..` disanitasi; key lama dengan backslash memerlukan migrasi manual jika pernah dipakai.
- `.bak` file auth kini tersedia sejak save pertama tanpa `.bak` valid; perilaku recovery didokumentasikan ulang.

### Documentation
- README dan `docs/auth-stores.md` diperbarui agar tidak menyebut driver non-peer sebagai peer dependency; `pg` tetap driver opsional yang dimuat lewat dynamic import.
- Dokumentasi backup menegaskan bahwa export gzip adalah plaintext, bukan terenkripsi.
- Dokumentasi PostgreSQL `lockSession` dan ownership raw factory dikoreksi: advisory lock bersifat session-scoped, contoh memakai dedicated `pg.Client`, dan shared pool memakai `ownership: 'borrowed'`.
- Label NekoDB tetap Experimental/Unverified Optional Adapter.
- `docs/upgrade-notes.md` menambahkan catatan perilaku auth store rc.3.

### Verification
- Auth Store targeted + full functional suite: 36 suite, 473 test pass dengan `CRASH_ROUNDS=1`.
- Full default 40 crash rounds tidak diklaim PASS pada environment low-memory; jalankan di host stabil bila release gate memerlukannya.

## 1.8.0-furina-rc.2 - 2026-12-01

### Added
- Hardened anti-folch guard for `sock.newsletterFollow`: closure-captured guard/callback, normalized JID validation (`Boom` 400), allowlist arrays/Sets, fail-closed predicate errors, structured logging, and runtime mutation protection.
- `DIFF-UPSTREAM.md` documenting fork additions over upstream Baileys.
- Modernized `AGENTS.md` with current architecture, API, Auth Store, lifecycle, testing, security, publishing, and Git rules.

### Changed
- README and GitHub README cleanup with verified feature claims, ESM quick starts, and documentation links.
- Anti-folch guard type now accepts `boolean`, `readonly string[]`, `ReadonlySet<string>`, or predicate.

### Fixed
- PostgreSQL: default advisory lock key kini diturunkan secara deterministik dari `schema + table` (signed 64-bit), dengan override `advisoryLockKey`.
- File auth store: session lock menggunakan exclusive create (`'wx'`), token ownership, fsync, dan stale-PID reclaim yang lebih aman.
- Auth keys: `keys.set` kini sequential dan fail-fast (partial write mungkin terjadi; caller wajib retry).

## 1.8.0-furina-rc.1 - 2026-11-29

### Added
- Crash-safe file Auth Store: atomic writes (tmp + fsync + rename + directory sync), validated rotating `creds.json.bak` with automatic restore and forensic `.corrupt-*` copies, strict credential shape validation (`assertCredentialsShape`), `onCorruptKey: 'throw' | 'quarantine'`, `onRecovery` hook, `fsyncKeys`, reference-counted per-file locks, and safe `clear()` restricted to `AUTH_KEY_TYPES`.
- PostgreSQL Auth Backend (Pure JS): `createPostgreSQLAuthStore` and `usePostgreSQLAuthState` using lazy dynamic `pg` import (zero native compilation), safe identifier quoting, atomic `compareAndSet`, transient exponential-backoff retries, owned vs borrowed connection lifecycle, and `makeCacheableSignalKeyStore`.
- Cross-process locks, retention & safe save: `lockSession` (PID lockfile with stale-PID reclaim for file store; `pg_try_advisory_lock`/`pg_advisory_unlock` for PostgreSQL), bounded quarantine retention (`maxQuarantineFiles`, default 20), SQLite `PRAGMA synchronous = FULL` alongside `WAL`, and `createSafeSaveCreds` helper with coalesced retry/backoff.

### Changed
- NekoDB: bounded `ids` lookup cache with LRU eviction (2048 entries) and serialized per-key `write`/`remove` queue cleanup.

## 1.7.0-furina - 2026-11-27

### Added
- **WhatsApp Business Android Preset (Experimental):** Added `Browsers.businessAndroid(browser)` (`SMB_ANDROID`) with preserved `webInfo` and `CHROME` companion platform registration, verified via live WhatsApp Business pairing-code and two-way LID messaging tests.
- **Multi-Platform Quick Start & Fork Metadata:** Added ESM Quick Start guides and detailed upstream fork parity metadata (`WhiskeySockets/Baileys v7.0.0-rc14`, commit `7e7b075`) in `README.md` and `.github/README.md`.

### Changed
- **Stable Promotion (`@latest`):** Promoted the `1.7.0-furina` release line (Node.js >= 22.0.0, dual CJS/ESM, upstream Baileys `7.0.0-rc14` parity, and Auth Store lifecycle helpers) from `@next` to `@latest`.
- **Documentation & Migration Guide:** Expanded `docs/upgrade-notes.md` with complete migration guidance from upstream Baileys v6 to v7 (`7.0.0-rc14`), LID/PN identity mapping, Trusted Contact tokens, and `Node.js >= 22.0.0` alignment across `engine-requirements.js`.

### Security
- **Video Thumbnail Command Hardening:** Replaced `child_process.exec` with `child_process.execFile` and strict input validation (`path`, `destPath`, `time`, `size.width`) plus a 30s timeout in `extractVideoThumb` (`src/Utils/messages-media.ts`).
- **Dependency Remediation:** Upgraded `basic-ftp` resolution to `6.2.4`, removed legacy `request` dependencies and duplicate lockfile in `proto-extract/`, and migrated `proto-extract/index.js` to native `fetch`.

## 1.7.0-furina-rc.2 - 2026-11-26

### Added
- **WhatsApp Business Android Preset (Experimental):** Added `Browsers.businessAndroid(browser)` (`SMB_ANDROID`) with preserved `webInfo` and `CHROME` companion platform registration for WhatsApp Business compatibility.
- **Multi-Platform Quick Start:** Added ESM Quick Start guides for Linux/Ubuntu, Windows/macOS Desktop, and experimental Android/Business Android companion modes in `README.md`.

### Changed
- **Documentation & Migration Guide:** Expanded `docs/upgrade-notes.md` with complete migration guidance from upstream Baileys v6 to v7 (`7.0.0-rc14`), LID/PN identity mapping, Trusted Contact tokens, and `Node.js >= 22.0.0` alignment across `engine-requirements.js`.

### Security
- **Dependency Remediation:** Upgraded `basic-ftp` resolution to `6.2.4`, removed legacy `request` dependencies and duplicate lockfile in `proto-extract/`, and migrated `proto-extract/index.js` to native `fetch`.

## 1.7.0-furina-rc.1 - 2026-11-25

### Fixed
- SQLite `compareAndSet` now reliably detects conditional mutation results, including structural drivers that return void from `run()`, by reading `changes` from the result or `SELECT changes()` on the same connection.
- Restored the historical `{ state, saveCreds }` runtime shape and default return type for owned SQLite/Mongo/Redis Auth State wrappers; close is available through the additive `closeAuthState(auth)` helper instead of a new wrapper field.
- Corrected documentation for Auth State examples, optional database drivers, SQLite CAS capability detection, and NekoDB connection shutdown.

### Added
- Public `closeAuthState` helper for closing Auth State wrappers whose connection is owned by the library.
- `docs/upgrade-notes.md` for differences between the development branch and the last npm package.
- SQLite CAS regression tests for supported, structural, unsupported, delete, and driver-throw paths.

### Changed
- Node.js engine range is now `>=22.0.0` (Node.js 20 is End-of-Life).
- NekoDB (`@nekodb/client`) is documented as *Experimental / Unverified Optional Adapter*.
- NekoDB internal test-seam exports are removed from the root package barrel while remaining available to internal unit tests.
- `URLGenerationOptions.fetchOpts.headers` now uses a structural, Node-safe header type instead of the DOM-only `HeadersInit` alias; existing `Headers`, `HeadersInit`, tuple-array, and record header values remain accepted.
- `@types/ws` moved from devDependencies to dependencies because published TypeScript declarations reference the `ws` type.

### Fixed
- Public TypeScript declarations no longer require the DOM lib for `URLGenerationOptions` link-preview header options.

## 1.6.0-furina - 2026-11-09

### Features
- Add optional Trakteer & Saweria WebSocket donation listeners.
- Support multi-target JIDs (PC, Group, Channel) for donation notifications.

### Security
- Add peerDependenciesMeta for optional donation packages to prevent CVE bloat.

## 1.5.0-furina - 2026-11-08

Rilis stabil pertama untuk fitur messaging Fase 8 & 9.

### Features
- AI Rich Message lengkap: `RichMessageBuilder`, `ORich`, embedded screens (A2UI), grid image/reels, album Messages, tombol native, LaTeX, product card, dan DSL markdown (`parseRichMarkdown`).
- `parseRichMarkdown`, `sendTable`, `sendAlbum`, `sendStatusMentions` (media), dan `sendAIRichMessage`.
- Global AI Icon: opsi `{ ai: true }` pada `sendMessage` **dan** `relayMessage`, plus `readRichMessage` untuk membaca `botMetadata`.
- Sticker Pack (`sendStickerPack`), PTV, dan Group Status Messages.
- Newsletter bulk follow (`bulkFollowNewsletter`) dan utilitas admin.
- Commerce: `sendPaymentRequest`, `sendProductCatalog`, `fetchCatalog`.
- VoIP Foundation: event `call` dan `rejectCall`.
- Multi-backend Auth Store: `useSQLiteAuthState`, `useMongoDBAuthState`, `useRedisAuthState`, `createFileAuthStore`.
- Username Management: `checkUsername`, `setUsername`, `setUsernamePin`, `getMyUsername`, `deleteUsername`, `findUserByUsername`.
- Message Search Index (`MessageSearchIndex`) — full-text & regex.
- Panorama Profile Picture (`updatePanoramaProfilePicture`).
- HD Media (`hd: true`) untuk gambar/video tanpa rekompresi.
- `MessageScheduler` & `AutoReplyEngine`.
- `AntiSpamFilter` dengan `scanLink` heuristik offline.
- `sendEventInvite` untuk undangan acara.

### Security
- Menghapus dependency deprecated `request`, menaikkan `link-preview-js` ke v5, dan menambal CVE tersisa (`form-data`, `lodash`, `zod`, `undici`, dll.).
- `assertSafeUrl` memvalidasi semua URL pada field media/link (mitigasi CVE-2026-23866).

## 1.5.0-furina-rc.1 - 2026-11-06

### Features
- Multi-backend Auth Store (SQLite, MongoDB, Redis, File).
- Username Management (check, set, find, delete).
- Message Search Index (regex & full-text).
- Panorama Profile Picture updater.
- HD Media support (hd: true).
- Message Scheduler & Auto-Reply Engine.
- Anti-Spam Filter (heuristic offline).

## 1.4.0-furina-rc.1 - 2026-11-06

### Features
- Global AI Icon option in sendMessage.
- Sticker Pack support, PTV, and Group Status Messages.
- Newsletter bulk follow and admin utilities.
- Commerce: Payment Request and Product Catalog.
- VoIP Foundation: Call events and rejectCall.

### Security
- Remove deprecated request, upgrade link-preview-js to v5, and patch remaining CVEs.

## 1.3.0-furina-rc.1 - 2026-11-02

### Features
- Complete AI Rich Message: RichMessageBuilder, ORich, embedded screens (A2UI), 3P widgets, UX primitives, album messages, AI icon, rich buttons, LaTeX/imagine/product cards, unified response V2, and a markdown DSL (`parseRichMarkdown`).
- Helpers: `sendTable`, `sendList`/`sendRichList`, `sendCodeBlock`, `sendLatex`, `sendLatexImage`, `sendMarkdown`, `sendUnifiedResponse`, `sendTableV2`/`sendCodeBlockV2`/`sendLinkV2`, `sendRichHtml`, `sendAlbum`, `sendStatusMentions` (media support), and `sendAIRichMessage`.
- Parser/decoder: `readRichMessage`, `readEmbeddedTabs`, `readEmbeddedSections`, `decodeAIRich`, `getPlainTextFromUnifiedResponse`.

### Security
- Mitigate production CVEs: bump `link-preview-js` to ^4.0.4 (SSRF) and pin `form-data`, `lodash`, `zod`, `undici` via resolutions.
- URL validation (`assertSafeUrl`) for all rich-message media/link fields (CVE-2026-23866 mitigation).

## 1.2.0-furina-rc.2 - 2026-10-31

### Features
- Add USyncBusinessProtocol to fetch business metadata (verifiedName, profileTag, pnJid).
### Fixed
- Improve searchByUsername parsing to support LID-only and SMB accounts.

## 1.2.0-furina-rc.1 - 2026-10-30

### Features
- Enhance searchByUsername to fully support WhatsApp Business (SMB) and LID-only accounts via USync contactType.

## 1.1.3-furina-rc.1 - 2026-10-29

### Security
- Backport CVE-2026-48063 (placeholderResendMessage validation).
- Replace @cacheable/node-cache with lru-cache to mitigate Shai-Hulud supply chain malware risk.
### Fixed
- Update dependencies (ws, protobufjs, pino, music-metadata) to close CVEs.

## 1.1.2-furina-rc.1 - 2026-10-25

- **Fix jids broadcast**: `CRMBroadcastSegment` sekarang punya field `jids?: string[]` (whitelist penerima, AND dengan filter lain, dinormalisasi via `jidNormalizedUser`). `validateSegment` mendeteksi `jids` sebagai filter sehingga tidak lagi memicu warning "TANPA FILTER"
- **Fix usync resolver**: `searchByUsername` memakai engine `executeUSyncQuery` (USyncQuery + USyncUser) alih-alih XML manual; mapping `lid`/`pn` dikoreksi (akun LID-only tidak lagi salah isi `pn`), deteksi akun bisnis hanya via bot profile. `resolveTarget` kini merutekan `@username` lewat usync (bukan branch JID mentah) dan menolak server non-WhatsApp
- **Fix stability reconnect**: perbaikan alur reconnect/sync agar tidak deadlock dan melewati penantian history sync 20s saat data sync sudah ada
- **Fix Lt-Hash**: `lt-hash` dikembalikan ke implementasi pure-JS (pointwise u16 add/sub + hkdf) — menghapus dependensi runtime `whatsapp-rust-bridge` yang ESM-only dan mematahkan tree CJS
- **CI**: ESLint flat config diperbaiki (lint file `.ts`/`.mts`, global ignores untuk `node_modules`/`lib`/dll agar tidak timeout) dan workflow E2E distabilkan (`continue-on-error`)

## 1.1.1-furina

- **Fix broken 1.1.0-furina**: paket terbit dengan `"type": "commonjs"` di root package.json — padahal `lib/WAProto/index.js` (satu salinan yang dipakai bersama oleh tree CJS dan ESM) berisi sintaks ESM. Root `type: "commonjs"` mematikan module-syntax detection Node sehingga `require()` dan `import` dari konsumer sama-sama gagal. Field tersebut dihapus, mengembalikan perilaku paket 1.0.5-furina yang terbukti jalan
- **Fix CJS entry**: `lt-hash` dikembalikan ke implementasi pure-JS (algoritma upstream: pointwise u16 add/sub + hkdf). `whatsapp-rust-bridge` ESM-only (exports map tanpa kondisi `require`) sehingga tree CJS gagal dimuat; sekarang tidak ada lagi import rust-bridge di jalur entry
- **Isi sama dengan 1.1.0-furina**: 24 perbaikan audit — kanonikalisasi JID lintas flow CRM, listener lifecycle (`dispose()`), memory bounded (conversation history, button tracker, pending updates, risk events), rolling hourly limiter, quarantine 403 persist, per-minute quota accounting, delivery tracker buffering, monotonic delivery status, owner check `areJidsSameUser`, guard content kosong, normalisasi channel JID, dry-run tanpa membebani health guard, latch per content window
- **Toolchain**: Yarn 4.9.2 runtime di-commit (`yarnPath`), `yarn.lock` reproducible, publish via GitHub Actions + npm Trusted Publishing (`publish.yml`, `workflow_dispatch`), rename ke `@vanzzz/furina-baileys`, README ringkas untuk npm + dokumentasi panjang di `docs/`
- 1.1.0-furina di-deprecate: jangan dipakai, gunakan 1.1.1-furina

## 1.0.6-furina

- **MessageBuilder rewrite**: full replace dengan quoted-inject di jalur relay, carousel pakai `buildCarouselNodes(jid)`, error prefix `[furina-builder]`
- **Fix node bot private chat**: `buildCarouselNodes(jid)` tambah node `bot` (`biz_bot=1`) — button + carousel sekarang render di WA ORI private chat (verified real device)
- **Fix bug**: `setQuoted()` + button (sebelumnya quote di-drop), `addCard()` tolak kartu tanpa media, `setViewOnce()` hanya image/video, carousel upload gagal reset `hasMediaAttachment`
- **Modular refactor**: 7 file messaging dipindah ke `src/Utils/messaging/` (`types.ts`, `senders.ts`, `carousel.ts`, `message-builder.ts`, `button-tracker.ts`, `button-builders.ts`, `index.ts`)
- **Resolver upgrade**: capture mapping dari `messaging-history.set` + `contacts.upsert` + `contacts.update` + private chat (`remoteJidAlt`), helper `normalizeJid()`, `toWhatsAppLink()`, `fromWhatsAppLink()`, `resolveMany()` chunk 5
- **Known issue**: `viewOnce` outgoing masih silent drop di upstream `7.0.0-rc14` (bug platform, bukan fork). Badge AI muncul di private chat sebagai efek node `bot`
- **Tooling**: migrasi ke npm 12.0.2, `yarn.lock` dihapus, `.gitignore` diperketat (auth_info_business, tests, docs)

## 1.0.5-furina

- **Modular split**: `buttons.ts` dipecah jadi `buttons-types.ts`, `buttons-builders.ts`, `button-tracker.ts`
- **Fitur baru**: `bottomSheet`, `limitedTimeOffer`, auto-inject `has_multiple_buttons`, tipe `call-permission`, tipe `pix`, payload `order` lengkap (`{value, offset}`), `sendProductList`
- **Rename**: `FURINA_BUTTON_LIMITS` → `FURINA_BUTTON_RULES`, `FURINA_CAROUSEL_LIMITS` → `FURINA_CAROUSEL_RULES`
- **Defensif**: `toNativeButton` throw eksplisit untuk tipe tak dikenal
- **Docs**: matriks tested-on-device + penjelasan jujur region/asset-gated (PIX, order, flow, product-list) + workaround seller Indo

## 1.0.4-furina

- Button interaktif native (reply/list/url/call/copy/reminder/location/address/catalog/order/flow)
- Carousel 1–10 kartu + tracker tap
- Stabilitas koneksi & pairing code native

## 1.0.3-furina

- CRM system lengkap (customer tracking, conversation, activity, analytics)
- Broadcast automation (personal/group/channel) dengan anti-ban delays
- Message detection 96+ tipe
- Furina Resolver (LID mapping + USync queries + legacy helpers)
- Anti-BAN protection (Gaussian delay, rate cap, health monitor)
- Custom pairing code dengan kustomisasi kode
- Custom browser identity

## 1.0.0-furina

- Initial fork dari WhiskeySockets/Baileys
- Stability layer (auto-reconnect, backoff, stealth mode)
- Dual CJS/ESM build
