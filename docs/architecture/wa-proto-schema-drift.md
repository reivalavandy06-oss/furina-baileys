# WAProto Schema Drift Audit

> **Audit historis.** Dokumen ini merekam audit per 2026-12-04 (`0288579`) dan tidak
> ditulis ulang. Status terkini ada di bagian paling bawah:
> [Update 2026-12-25 — status terkini](#update-2026-12-25--status-terkini).

Status: **research only** — tidak ada `src/**`, `WAProto/**`, test, package, workflow, atau dokumentasi lain yang diubah.
Tanggal audit: 2026-12-04. Branch: `master`. HEAD: `0288579`.

## 1. Status riset dan verdict

Riset ini membandingkan `WAProto/WAProto.proto` repo dengan hasil extractor WhatsApp Web terbaru untuk menentukan strategi sinkronisasi Batch 0 StickerAudio.

Verdict:

- Schema drift **nyata dan besar**: 2.123 baris ditambahkan, 382 baris dihapus, 26 field top-level baru pada `Message`, dan satu **renumber** `pollResultSnapshotMessageV3` dari 114 ke 115.
- Full extractor sync **belum aman** tanpa compatibility work: renumber V3 akan membuat pesan lama tidak ter-decode, dan extracted schema menghapus `LIDMigrationMappingSyncPayload` yang masih dipakai source.
- **Targeted sync untuk Batch 0 lebih aman**: tambahkan hanya field StickerAudio yang dibutuhkan, sambil mempertahankan field/tipe lama yang masih dipakai.
- StickerAudio schema **tersedia** di bundle terbaru, tetapi wire capture dan media key domain tetap **NOT RUN**.

## 2. Sumber dan hash

| Item | Nilai |
|---|---|
| Repo proto | `WAProto/WAProto.proto` |
| Repo WhatsApp version | `2.3000.1029496320` |
| Repo SHA-256 | `4bab5324186daf8de5ab592548ee80dfc753651667fa9411e0666837f90e4c8d` |
| Extracted proto | `/tmp/opencode/sticker-proto-research/WAProto/WAProto.proto` |
| Extracted WhatsApp version | `2.3000.1057286283` |
| Extracted SHA-256 | `607e6117d201bf15b297e2805b3fbbcd2d4520f5f475feafcb72d3c0d8ded523` |
| Extractor source JS | `https://static.whatsapp.net/rsrc.php/v4/yk/r/ouYsa_ms9Kg.js` |

Diff disimpan di `/tmp/opencode/wa-proto.diff`. Extractor tidak dijalankan di repo utama.

## 3. Statistik diff

```text
git diff --no-index --stat:
 1 file changed, 2123 insertions(+), 382 deletions(-)

diff -u line count: 4727 lines
```

Ringkasan struktur:

| Kategori | Jumlah |
|---|---:|
| Top-level `message` ditambahkan | 38 |
| Top-level `message` dihapus | 4 |
| Top-level `enum` ditambahkan | 2 |
| Top-level `enum` dihapus | 0 |
| `Message` top-level field ditambahkan | 26 |
| `Message` top-level field dihapus | 0 |
| `Message` top-level field di-renumber | 1 |
| `Message` top-level type berubah | 0 |

## 4. Tabel `Message` top-level

| Field | Repo | Extracted | Status |
|---|---:|---:|---|
| `pollResultSnapshotMessageV3` | 114 | 115 | **RENUMBER** |
| `newsletterAdminProfileMessage` | — | 116 | ADDED |
| `spoilerMessage` | — | 118 | ADDED |
| `pollCreationMessageV6` | — | 119 | ADDED |
| `conditionalRevealMessage` | — | 120 | ADDED |
| `pollAddOptionMessage` | — | 121 | ADDED |
| `eventInviteMessage` | — | 122 | ADDED |
| `groupRootKeyShare` | — | 123 | ADDED |
| `paymentReminderMessage` | — | 124 | ADDED |
| `splitPaymentMessage` | — | 125 | ADDED |
| `newsletterAdminProfileStatusMessage` | — | 126 | ADDED |
| `rootSecretDistributeMessage` | — | 127 | ADDED |
| `splitPaymentUpdateMessage` | — | 128 | ADDED |
| `musicMessage` | — | 129 | ADDED |
| `statusLinkPreviewMetadata` | — | 130 | ADDED |
| `botPlatformRegistrationSuccessMessage` | — | 131 | ADDED |
| `newsletterScheduledMessage` | — | 132 | ADDED |
| `acp2SettingMessage` | — | 133 | ADDED |
| `audioStickerMessage` | — | 134 | ADDED |
| `instantImageMessage` | — | 135 | ADDED |
| `requestLocationMessage` | — | 136 | ADDED |
| `botGroupParticipantMessage` | — | 137 | ADDED |
| `requestLocationUpdateMessage` | — | 138 | ADDED |
| `vpcRequestMessage` | — | 139 | ADDED |
| `instantVideoMessage` | — | 140 | ADDED |
| `paymentDetailsMessage` | — | 141 | ADDED |
| `audioStickerPackMessage` | — | 142 | ADDED |

Tidak ada field `Message` top-level yang dihapus atau berubah tipe. Field 117 tidak muncul di schema extracted.

## 5. Tabel message/field lain yang berubah

| Message/field | Perubahan |
|---|---|
| `StickerMessage` | `mediaKeyDomain=23` **hilang**; `premium=24`, `emojis=25`, dan `oneof audio { AudioMessage audioMessage = 26 }` ditambahkan. |
| `AudioMessage` | `mediaKeyDomain=23` **hilang**; `caption=24` ditambahkan. |
| `DocumentMessage` | `mediaKeyDomain=22` **hilang**; `qrUrl=23` ditambahkan. |
| `ImageMessage` | `mediaKeyDomain=33` **hilang**. |
| `VideoMessage` | `mediaKeyDomain=32` **hilang**; `dashManifestUrl=33`, `smartThumbnailTs=34` ditambahkan. |
| `MMSThumbnailMetadata` | `mediaKeyDomain=8` **hilang**. |
| `ExtendedTextMessage` | `faviconMMSMetadata=33` berganti nama menjadi `faviconMmsMetadata=33` (nomor/tipe sama). |
| `StickerMetadata` | `audio=15` (`StickerAudio`) ditambahkan. |
| `StickerAction` | `audio=14` (`StickerAudio`) ditambahkan. |
| `StickerAudio` | Message baru: `url=1`, `mimetype=2`, `fileSha256=3`, `fileLength=4`, `seconds=5`, `mediaKey=7`, `fileEncSha256=8`, `directPath=9`, `mediaKeyTimestamp=10`, `waveform=19`. |
| `PollCreationMessage` | Field baru `endTime=9`, `hideParticipantName=10`, `allowAddOption=11`, `shuffleOptions=12`; `Option.optionDatetime=3`. |
| `PollAddOptionMessage` | Message baru: `pollCreationMessageKey=1`, `addOption=2`, `metadata=3`. |
| `ConditionalRevealMessage` | Message baru: `encPayload=1`, `encIv=2`, `conditionalRevealMessageType=3`, `revealKeyId=4`. |
| `EventInviteMessage` | Message baru: `contextInfo=1`, `eventId=2`, `eventTitle=3`, `jpegThumbnail=4`, `startTime=5`, `caption=6`, `isCanceled=7`, `endTime=8`, `callLink=9`, `coverImageHandle=10`, `locationName=11`, `lastUpdatedTsUsec=12`, `status=13`. |
| `MusicMessage` | Message baru: `embeddedMusic=1`, `songUri=2`, `artworkUri=3`, `style=4`, `contextInfo=5`, `lyrics=6`. |
| `StatusLinkPreviewMetadata` | Message baru: `style=1` dengan enum `AUTO/COMPACT/FULL/IMMERSIVE`. |
| `RequestLocationMessage` | Message baru dengan `contextInfo=1`. |
| `RequestLocationUpdateMessage` | Message baru: `key=1`, `updateType=2`, `senderTimestampMs=3`. |
| `VpcRequestMessage` | Message baru: `payloadSchemaVersion=1`, `scopeHint=3`, `token=4`. |
| `PaymentDetailsMessage` | Message baru: `serviceType=1`, `amount=2`, `payeeName=3`, `payerName=4`, `transactionTimestampMs=5`, `transactionId=6`, `status=7`, `contextInfo=17`. |
| `BotMetadata` | `avatarMetadata=1` hilang; field 34–45 ditambahkan (bot document/group/rendering/tool-call metadata, dll.). |
| `MediaKeyDomain` | Enum berpindah dari nested `Message.MediaKeyDomain` ke top-level `MediaKeyDomain`; field media yang memakainya hilang. |

Message top-level yang **hilang** dari extracted schema:

| Message | Dampak |
|---|---|
| `BotAvatarMetadata` | Generated-only saat ini; public declaration berubah. |
| `LIDMigrationMapping` | Generated-only saat ini. |
| `LIDMigrationMappingSyncPayload` | **Dipakai `src/Utils/process-message.ts:547`** — full sync akan merusak compile/source. |
| `Reportable` | Generated-only saat ini. |

## 6. Analisis kompatibilitas

### 6.1 Renumber `pollResultSnapshotMessageV3` 114 → 115

Ini perubahan nyata pada extracted schema dan bundle `internalSpec` terbaru, bukan sekadar tambahan field.

- Generated `WAProto/index.js` lama meng-encode V3 dengan field tag `914` (`114 << 3 | 2`); decode lama juga memakai tag tersebut.
- Schema baru akan meng-encode/decode field 115 (tag `922`).
- Pesan lama yang membawa field 114 tidak akan mengisi `pollResultSnapshotMessageV3` pada schema baru; generated decoder tidak memakai `$unknownFields`.
- Dampak source saat ini: `src/Utils/crm/message-detector.ts:137` dan `src/Utils/crm/types.ts:97` mengandalkan field tersebut. Tidak ada test yang mengunci nomor lama.

**Compatibility harus diselesaikan sebelum full sync.** Minimal perlu salah satu:

1. Pertahankan field legacy 114 di schema repo (misalnya `pollResultSnapshotMessageV3Legacy`) dan merge saat decode, atau
2. Tambahkan decoder kompatibilitas yang membaca field 114 dari payload lama sebelum decode schema baru, atau
3. Terima breaking change secara eksplisit dan dokumentasikan bahwa snapshot V3 lama tidak lagi terdeteksi.

Opsi 3 tidak disarankan untuk library publik tanpa keputusan rilis yang jelas.

### 6.2 `mediaKeyDomain` hilang

`AudioMessage.mediaKeyDomain`, `StickerMessage.mediaKeyDomain`, `DocumentMessage.mediaKeyDomain`, `ImageMessage.mediaKeyDomain`, `VideoMessage.mediaKeyDomain`, dan `MMSThumbnailMetadata.mediaKeyDomain` hilang dari extracted schema.

- Tidak ada referensi `mediaKeyDomain` di `src/**`.
- Ada 12 referensi di `WAProto/index.d.ts` (public generated declarations).
- Full sync akan menghapus field dari public TypeScript type dan dapat memecahkan consumer yang memakainya.
- Untuk Batch 0, pertahankan field lama di proto repo; jangan menghapus hanya karena extracted schema tidak memuatnya.

### 6.3 `LIDMigrationMappingSyncPayload`

Extracted schema menghapus `LIDMigrationMappingSyncPayload`, tetapi `src/Utils/process-message.ts:547` masih memanggil:

```ts
proto.LIDMigrationMappingSyncPayload.decode(encodedPayload)
```

Full sync tanpa compatibility akan membuat source tidak compile. Ini adalah blocker konkret, bukan preferensi.

### 6.4 Generated declarations dan public API

Full sync akan mengubah:

- field dan message di `WAProto/index.d.ts`;
- tag encode/decode di `WAProto/index.js`;
- tipe yang diekspor lewat package.

Perubahan ini compatibility-sensitive. Perlu review diff generated declaration dan consumer-facing type.

## 7. Dampak ke roadmap

Schema-available setelah sync:

- `audioStickerMessage` dan `audioStickerPackMessage` sebagai wrapper.
- `StickerMessage.audioMessage` (`AudioMessage`) dan `StickerMessage.premium`/`emojis`.
- `StickerAudio` untuk metadata sticker/action.
- Event invite, poll V6/add-option, conditional reveal, music, status link preview, instant image/video, request location, VPC request, payment details.

Tetap butuh capture/live test:

- nesting wire final `audioStickerMessage.message.stickerMessage.audioMessage`;
- media key domain audio;
- atribut stanza;
- perilaku send/upload/download;
- `audioStickerPackMessage` payload;
- apakah WhatsApp server menerima payload tersebut dari client Web.

Schema tersedia **tidak** berarti fitur live sudah aktif atau aman diimplementasikan.

## 8. Rekomendasi sync: targeted vs full

**Rekomendasi: targeted sync untuk Batch 0, bukan full sync.**

Alasan berbasis bukti:

1. Renumber V3 114→115 nyata dan belum punya compatibility layer.
2. Full sync menghapus `LIDMigrationMappingSyncPayload` yang masih dipakai source.
3. Full sync menghapus `mediaKeyDomain` dari public generated types.
4. Diff 4.727 baris dan 38 message baru menambah risiko review/test.
5. Batch 0 hanya membutuhkan field StickerAudio tertentu; tidak perlu seluruh schema drift.

Targeted sync yang disarankan (belum diterapkan):

- Pertahankan `pollResultSnapshotMessageV3=114`.
- Pertahankan `LIDMigrationMappingSyncPayload`, `LIDMigrationMapping`, dan field `mediaKeyDomain` lama.
- Tambahkan:
  - `Message.audioStickerMessage=134`
  - `Message.audioStickerPackMessage=142`
  - `StickerMessage.premium=24`
  - `StickerMessage.emojis=25`
  - `StickerMessage.oneof audio { AudioMessage audioMessage=26 }`
  - `AudioMessage.caption=24`
  - `StickerAudio` (message baru)
  - `StickerMetadata.audio=15`
  - `StickerAction.audio=14`
- Regenerate lewat generator resmi setelah patch proto; review generated diff.
- Dokumentasikan bahwa repo sengaja mempertahankan V3=114 sebagai compatibility exception sampai full sync disetujui.

Full sync baru dipertimbangkan setelah compatibility plan untuk V3 dan `LIDMigrationMappingSyncPayload` disetujui.

## 9. Rencana validasi Batch 0

Jika targeted sync disetujui:

1. Buat branch terpisah (jangan di `master`).
2. Patch `WAProto/WAProto.proto` secara targeted.
3. Jalankan `yarn gen:protobuf`.
4. Review diff `WAProto/index.js` dan `WAProto/index.d.ts`.
5. `yarn tsc --noEmit`.
6. Fixture round-trip:
   - encode/decode `audioStickerMessage` field 134;
   - encode/decode `StickerMessage.audioMessage` field 26;
   - pastikan field tag tidak bertabrakan dengan V3=114.
7. `yarn test` dan `yarn build`.
8. Cek public declaration diff untuk `mediaKeyDomain` dan V3.
9. Jangan menambahkan send/download sebelum capture.

## 10. Risiko dan open questions

- Apakah renumber V3 114→115 disertai migrasi server, atau pesan lama tetap memakai 114?
- Apakah `LIDMigrationMappingSyncPayload` benar-benar dihapus, atau extractor tidak menangkapnya?
- Apakah `mediaKeyDomain` benar-benar dihapus, atau berpindah ke mekanisme lain?
- Apakah `audioStickerMessage` hanya consumption dan belum ada send path?
- Apakah audio sticker menggunakan `Audio` atau `Image` HKDF?
- Apakah `StickerAudio` (metadata) dan `StickerMessage.audioMessage` (pesan) harus diisi bersamaan?
- Bagaimana forward/reply mempertahankan wrapper dan contextInfo?
- Apakah `audioStickerPackMessage` memakai `StickerPackMessage` di dalam wrapper?

## 11. Daftar item yang TIDAK boleh diimplementasikan dulu

- Full extractor sync ke `WAProto` repo.
- Renumber `pollResultSnapshotMessageV3` ke 115 tanpa compatibility layer.
- Penghapusan `LIDMigrationMappingSyncPayload` atau `LIDMigrationMapping`.
- Penghapusan field `mediaKeyDomain` dari public generated types.
- Implementasi send `audioStickerMessage`.
- Implementasi download audio sticker tanpa capture/media-key verification.
- Klaim bahwa `audioStickerPackMessage` sudah siap dipakai.
- Live WhatsApp test atau capture tanpa persetujuan terpisah.

### Batch 0a attempt 1 — generator gate

Tanggal: 2026-12-04. Branch: `feat/waproto-sticker-audio-schema`.

- `yarn gen:protobuf` dari root gagal karena `GenerateStatics.sh` memakai path relatif yang mengasumsikan cwd `WAProto/` (`./WAProto.proto`, `./fix-imports.js`).
- `fix-imports.js` memakai sintaks ESM dan membutuhkan konteks modul; repo root tidak memiliki `"type": "module"`.
- Toolchain repo `protobufjs-cli 1.3.3` + `protobufjs 7.6.6` menghasilkan `WAProto/index.js` **+26.225 / −9.405** dan `index.d.ts` byte-identical. Diff berasal dari boilerplate codegen baru (`__proto__` guard, recursion limit, range check, `isObject`), bukan dari perubahan schema.
- Toolchain isolated `protobufjs-cli 1.2.0` + `protobufjs 7.5.3` mereproduksi baseline byte-identical:
  - `index.js` = `87c18c860e17ec66ecd5e1e5d4cf95a901bc4968d3318ad9238a66e20eee1684`
  - `index.d.ts` = `30c550766e030bb4c7a2e2eab03e91e23e6710e70a178ea31701ebcfe7d1bc30`
- Keputusan: gunakan isolated `1.2.0/7.5.3` untuk Batch 0a. Perbaikan `GenerateStatics.sh` dicatat sebagai follow-up H1 dan tidak dicampur ke PR schema.

### Batch 0a — executed

Tanggal: 2026-12-04. Branch: `feat/waproto-sticker-audio-schema`.

Field yang ditambahkan (3 hunk, +8 baris proto):

- `Message.audioStickerMessage = 134` (`FutureProofMessage`)
- `Message.audioStickerPackMessage = 142` (`FutureProofMessage`)
- `StickerMessage.premium = 24` (`int32`)
- `StickerMessage.emojis = 25` (`string`)
- `StickerMessage.oneof audio { AudioMessage audioMessage = 26 }`
- `AudioMessage.caption = 24` (`string`)

Yang sengaja dipertahankan:

- `pollResultSnapshotMessageV3 = 114` dengan tag encode `914`
- `LIDMigrationMapping`
- `LIDMigrationMappingSyncPayload`
- `mediaKeyDomain` pada `AudioMessage` dan `StickerMessage`

Diff generated nyata:

| File | Insertions | Deletions |
|---|---:|---:|
| `WAProto/WAProto.proto` | 8 | 0 |
| `WAProto/index.js` | 131 | 0 |
| `WAProto/index.d.ts` | 13 | 0 |

Hasil validasi:

- Test baru `src/__tests__/WAProto/sticker-audio-schema.test.ts`: **9/9 pass**.
- `yarn tsc --noEmit`: **pass**.
- Full suite `NODE_OPTIONS="--max-old-space-size=512" yarn test --runInBand`: **OOM (exit 129)**, bukan hasil test.
- Full suite `NODE_OPTIONS="--max-old-space-size=2048" CRASH_ROUNDS=1 yarn test --runInBand`: **96 suites, 1.548 tests pass**.
- `yarn build`: **pass**.
- `npm run security:check`: **pass**.
- `npm run check:docs`: **pass**.
- `git diff --check`: **pass**.

Catatan: belum ada send/download dan belum ada `StickerAudio` metadata. Batch ini hanya schema pesan untuk decode/encode sound sticker.

### Batch 0b — StickerAudio metadata (executed)

Tanggal: 2026-12-04. Branch: `feat/waproto-sticker-audio-schema`.

Field yang ditambahkan:

- `StickerAudio`: field `1–5`, `7–10`, `19` (`url`, `mimetype`, `fileSha256`, `fileLength`, `seconds`, `mediaKey`, `fileEncSha256`, `directPath`, `mediaKeyTimestamp`, `waveform`).
- `StickerMetadata.audio = 15`.
- `StickerAction.audio = 14`.

Hash setelah patch:

| File | SHA-256 |
|---|---|
| `WAProto.proto` | `07f01f05429d59b0c99a2763373a53220ca5938f71e79ae3acc709a42b0d66fd` |
| `index.js` | `7ee397c9f32f4f4757104f6de83b96b68e6887e8c3148b3c4dd4a959d23fc3b5` |
| `index.d.ts` | `d6d8d3b285955c76ef1c3ec330d9649a609b1dbcd90cc1e7bd307d6098e59116` |

Diff generated nyata:

| File | Insertions | Deletions |
|---|---:|---:|
| `WAProto/WAProto.proto` | 15 | 0 |
| `WAProto/index.js` | 355 | 0 |
| `WAProto/index.d.ts` | 38 | 0 |

Hasil validasi:

- Test baru `src/__tests__/WAProto/sticker-audio-metadata.test.ts`: **8/8 pass**.
- `yarn tsc --noEmit`: **pass**.
- Full suite `NODE_OPTIONS="--max-old-space-size=2048" CRASH_ROUNDS=1 yarn test --runInBand`: **97 suites, 1.556 tests pass**.
- `yarn build`: **pass**.
- `npm run security:check`: **pass**.
- `npm run check:docs`: **pass**.
- `git diff --check`: **pass**.
- Heap 512 MB tidak dijalankan ulang pada 0b; percobaan 0a OOM (exit 129).

Catatan: metadata only; belum dipakai runtime, belum ada send/download, dan belum ada perubahan socket behavior.

## Update 2026-12-25 — status terkini

Bagian ini menambahkan status terbaru tanpa menulis ulang tabel dan evidence audit historis di atas.

- **Proto branch fitur** saat ini: versi `2.3000.1058448691`. Targeted sync sudah dilakukan untuk `audioStickerMessage=134`, metadata `StickerMessage`/`AudioMessage`/`StickerAudio`, dan `requestLocationMessage=136` + nested `RequestLocationMessage`. `pollResultSnapshotMessageV3=114`, `LIDMigrationMappingSyncPayload`, `LIDMigrationMapping`, dan field `mediaKeyDomain` lama tetap dipertahankan.
- **Generator**: memakai `protobufjs-cli ^2.7.1` + regex `$String`/`$Number` di `fix-imports.js`; `GenerateStatics.sh` sudah cwd-independent dan gagal bila `index.d.ts` kosong.
- **Master `afab0287`**: PR proto otomatis #7 sempat merge lalu di-revert karena memecahkan `tsc`; master tetap di proto lama dan belum full-sync.
- **Ditunda**: full proto sync masih ditunda; `pollCreationMessageV6` (#3068) masih diblokir karena fork belum punya field 119 dan `src/Utils/group-history.ts` belum ada.
- **Live WhatsApp verification**: NOT RUN.
