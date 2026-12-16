# StickerAudio Wire and Implementation Verification

Status: **implemented and unit-tested; DM Ogg playback VERIFIED/user-reported; DM MP4/M4A payload/download verified but playback FAILED on the target client; group Ogg payload/download VERIFIED and playback user-reported OK; sender ack/pending anomaly and Bad MAC session errors remain unexplained; the sound sticker API accepts Ogg Opus only and rejects MP4/M4A; experimental**.
Last updated: **2026-12-15**.

Sections 1–10 and Capture 1a below preserve the **historical research snapshot** from 2026-12-04/05. Their implementation recommendations and “not implemented/not run” statements describe that earlier point in time and are superseded by the current live verification and status matrix near the end of this document. Capture facts remain historical evidence.

## Current summary

- Receive normalization and `{ sticker, sound }` send support are implemented and unit-tested.
- Live DM sends using Ogg Opus and MP4/M4A both produced the `audioStickerMessage` wrapper; separate sticker/audio downloads matched their source SHA-256 and lengths. Ogg playback was user-reported OK, while MP4/M4A playback failed on the verified target client (see Live DM verification), so the API now rejects MP4/M4A.
- A live group send on 2026-12-14 produced the same wrapper; separate sticker/audio downloads matched their source SHA-256 and lengths. Receipt was not captured; the test window overlapped a Meta/WhatsApp outage. Group Ogg playback was later confirmed on the target device (2026-12-15, user-reported), and a one-send retest repeated payload/download verification.
- Ogg DM playback was reported by the recipient as audible after tapping the audio button. **MP4/M4A playback failed on the verified target client ("Tidak bisa memutar suara stiker"), while group Ogg playback is user-reported OK.**
- The sound sticker API accepts **Ogg Opus only**; MP4/M4A input is rejected with Boom 400 before any upload. This reflects playback failure on one verified target client, not a claim that every client rejects MP4/M4A.
- The active default WhatsApp Web version is `[2,3000,1058448691]`. The previous default `[2,3000,1043857760]` was rejected with `405` at `lla`; the new default connected and was used for the M4A and group live sends.
- Treat send support as **experimental**. The sender device still shows pending bubbles for both the old and the retest group messages even though the target device can play the old message; this sender pending/ack anomaly and the receive-side libsignal `Bad MAC` errors from the retest are tracked as a separate open issue. Pack messages, complete stanza attributes, and receipt capture remain unverified or partial. Group send payload/download verification is not proof of delivery (ack/receipt were not observed).

## Historical research snapshot — 2026-12-04

### 1. Status riset dan ringkasan verdict (historical)

Riset ini memverifikasi klaim `StickerAudio` terhadap WhatsApp Web bundle terbaru dan schema hasil extractor resmi repo.

Ringkasan:

- `Message.audioStickerMessage = 134` **ada** di schema WhatsApp Web terbaru dan merupakan `FutureProofMessage`.
- `Message.audioStickerPackMessage = 142` **ada** dan juga `FutureProofMessage`.
- `StickerMessage.audioMessage = 26` **ada**, berada dalam `oneof audio` dan bertipe `Message.AudioMessage`.
- Field-field tersebut **belum ada** di `WAProto/WAProto.proto` repo (versi `2.3000.1029496320`).
- Bundle WhatsApp Web terbaru memetakan `audioStickerMessage` ke `EncMediaType.Sticker` dan `audioStickerPackMessage` ke `EncMediaType.StickerPack`.
- Bundle juga mem-parse `StickerMessage.audioMessage` sebagai `stickerAudio`, dengan validasi mimetype audio, media key 32 byte, direct path, dan ukuran > 0.
- Pada tanggal riset ini, **wire capture belum tersedia** dan kesimpulan saat itu menyatakan payload/media-key/stanza belum terverifikasi. Capture dan live send berikutnya dicatat pada bagian yang lebih baru.
- Verdict historis saat itu: **Batch 0 (schema + read/forward plumbing) layak dilanjutkan secara terbatas. Batch 1a (send/download) belum layak sampai capture tersedia.** Ini bukan status implementasi saat ini.

## 2. Fakta schema pada snapshot 2026-12-04 (historical)

Sumber: `WAProto/WAProto.proto` repo (header `WhatsApp Version: 2.3000.1029496320`).

| Fakta | Status | Sumber |
|---|---|---|
| `Message` max field | **VERIFIED** — field terakhir `pollResultSnapshotMessageV3 = 114` | `WAProto/WAProto.proto` |
| `StickerMessage` max field | **VERIFIED** — `mediaKeyDomain = 23` | `WAProto/WAProto.proto` |
| `audioStickerMessage` ada? | **TIDAK ADA** di repo | `WAProto/WAProto.proto` |
| `audioStickerPackMessage` ada? | **TIDAK ADA** di repo | `WAProto/WAProto.proto` |
| `StickerMessage.audioMessage` ada? | **TIDAK ADA** di repo | `WAProto/WAProto.proto` |
| `AudioMessage` ada? | **VERIFIED** — field 1–23 | `WAProto/WAProto.proto` |
| `FutureProofMessage.message` | **VERIFIED** — field 1 | `WAProto/WAProto.proto` |
| `ExtendedTextMessage.viewOnce` | **VERIFIED** — field 30 | `WAProto/WAProto.proto` |

Generated output `WAProto/index.js` / `index.d.ts` hanya mencerminkan schema lama; tidak dijadikan sumber kebenaran.

## 3. Hasil extractor

Extractor resmi `proto-extract/` dijalankan pada salinan sementara, bukan repo utama:

```text
/tmp/opencode/sticker-proto-research/proto-extract
/tmp/opencode/sticker-proto-research/WAProto/WAProto.proto
```

Hasil:

| Item | Nilai |
|---|---|
| WhatsApp Web version | `2.3000.1057286283` |
| Source JS | WhatsApp Web bundle (source URL omitted) |
| Waktu ekstraksi | 2026-12-04 12:44:17 +07:00 |
| SHA-256 hasil | `607e6117d201bf15b297e2805b3fbbcd2d4520f5f475feafcb72d3c0d8ded523` |
| Ukuran file | 238.191 byte |
| Repo `WAProto.proto` SHA-256 | `4bab5324186daf8de5ab592548ee80dfc753651667fa9411e0666837f90e4c8d` |

Field baru yang muncul di hasil extractor:

```text
Message.audioStickerMessage = 134        (FutureProofMessage)
Message.audioStickerPackMessage = 142    (FutureProofMessage)
StickerMessage.premium = 24
StickerMessage.emojis = 25
StickerMessage.audioMessage = 26         (oneof audio, Message.AudioMessage)
```

`Message` pada schema hasil extractor berakhir di field `142` (`audioStickerPackMessage`).

Schema hasil extractor juga berbeda pada `AudioMessage`:

```text
AudioMessage.caption = 24
```

`AudioMessage.mediaKeyDomain = 23` dan `StickerMessage.mediaKeyDomain = 23` yang ada di repo **tidak muncul** pada hasil extractor ini. Jangan menyimpulkan field itu dihapus permanen; ini adalah schema drift yang perlu diverifikasi ulang saat upgrade.

## 4. Tabel bukti wire (historical, before live capture)

| Fakta | Status | Sumber |
|---|---|---|
| `Message.audioStickerMessage` bernomor 134 | **VERIFIED (schema)** | Extracted `WAProto.proto`; bundle `internalSpec` |
| `Message.audioStickerPackMessage` bernomor 142 | **VERIFIED (schema)** | Extracted `WAProto.proto`; bundle `internalSpec` |
| `StickerMessage.audioMessage` bernomor 26, `oneof audio`, tipe `AudioMessage` | **VERIFIED (schema)** | Extracted `WAProto.proto` |
| `audioStickerMessage` bertipe `FutureProofMessage` | **VERIFIED (schema)** | Extracted `WAProto.proto` |
| Bundle memetakan `audioStickerMessage` ke `EncMediaType.Sticker` | **VERIFIED (bundle code)** | `wa-bundle.js` fetched from WhatsApp Web |
| Bundle memetakan `audioStickerPackMessage` ke `EncMediaType.StickerPack` | **VERIFIED (bundle code)** | `wa-bundle.js` |
| Bundle mem-parse `StickerMessage.audioMessage` sebagai `stickerAudio` | **VERIFIED (bundle code)** | `WAWebStickersParseStickerAudio` call site |
| Mimetype audio yang divalidasi | **VERIFIED (bundle code)** — `audio/ogg; codecs=opus`, `audio/mp4`, `audio/m4a`, `audio/x-m4a` | Bundle validation set |
| Panjang media key | **VERIFIED (bundle code)** — 32 byte | Bundle validation |
| Payload pasti `audioStickerMessage.message.stickerMessage.audioMessage` | **UNVERIFIED pada 2026-12-04** — inferensi sebelum capture; kemudian dikonfirmasi oleh Capture 1a dan live DM di bawah | Schema + bundle call site saat riset |
| Media key domain untuk audio di dalam sticker | **NOT RUN** — tidak ada capture dan schema drift | — |
| Atribut stanza `mediatype`/`type` untuk payload ini | **UNVERIFIED pada snapshot ini** — bukti live selanjutnya masih parsial; lihat Live DM verification | Bundle code |
| `audioStickerPackMessage` wire detail | **NOT RUN** — di luar Batch 1 | — |

**Pada snapshot 2026-12-04, wire capture belum tersedia.** Kalimat resmi saat itu:

> **NOT RUN: capture sound sticker belum tersedia.**

## 5. Bentuk wire yang terverifikasi, atau NOT RUN (historical, before live capture)

Yang terverifikasi dari schema:

```text
Message
  audioStickerMessage (134, FutureProofMessage)
    message (1, Message)

Message.StickerMessage
  audioMessage (26, oneof audio, Message.AudioMessage)
```

Bentuk yang **paling mungkin** untuk payload sound sticker, tetapi belum capture-verified:

```text
Message
  audioStickerMessage {
    message {
      stickerMessage {
        ...field sticker biasa...
        audioMessage { ...field AudioMessage... }
      }
    }
  }
```

Alasan inferensi:

- Wrapper `audioStickerMessage` bertipe `FutureProofMessage`.
- Bundle men-unwrap wrapper tersebut saat `isSoundStickerConsumptionEnabled()` aktif.
- Parser `WAWebStickersParseStickerAudio` menerima `audioMessage` dari `StickerMessage` (`p.audioMessage`) bersama `baseMessage`.
- Bundle memetakan wrapper ke `EncMediaType.Sticker`, konsisten dengan payload utama berupa sticker.

Ini **bukan** bukti capture. Jangan mengimplementasikan send berdasarkan bentuk ini tanpa capture.

## 6. Implikasi send/receive/forward/download (historical, before implementation)

Analisis berikut merekam keadaan sebelum implementasi receive/send; jangan gunakan pernyataan kala itu sebagai status repo saat ini.

### Send

`src/Utils/messages.ts`:

- `prepareWAMessageMedia` memilih media dari `MEDIA_KEYS`; saat ini hanya audio, image, video, document, sticker, dan media lain yang sudah terdaftar.
- Tidak ada `AnyMessageContent` atau `MEDIA_KEYS` untuk `audioSticker`.
- `generateWAMessageContent` tidak membentuk wrapper `audioStickerMessage`/`audioStickerPackMessage`.
- Untuk mengirim, audio dan sticker harus di-upload terpisah atau dalam satu alur baru; lokasi upload yang tepat belum terverifikasi.

`src/Socket/messages-send.ts`:

- `relayMessage` menentukan atribut stanza `mediatype` lewat `getMediaType(message)`.
- `getMediaType` hanya mengenali `audioMessage`, `stickerMessage`, dan media top-level lain; tidak mengenali `audioStickerMessage`.
- Bundle WhatsApp memetakan `audioStickerMessage` ke `EncMediaType.Sticker`, sehingga `mediatype` yang diharapkan kemungkinan `sticker`, bukan `audio`/`ptt`. Ini **belum capture-verified**.

### Receive

`src/Utils/process-message.ts`:

- `normalizeMessageContent` dipakai pada receive path.
- Daftar future-proof yang di-unwrap saat ini: `ephemeralMessage`, `viewOnceMessage`, `documentWithCaptionMessage`, `viewOnceMessageV2`, `viewOnceMessageV2Extension`, `editedMessage`, `associatedChildMessage`, `groupStatusMessage`, `groupStatusMessageV2`.
- `audioStickerMessage` dan `audioStickerPackMessage` **tidak** ada di daftar tersebut.
- Akibatnya wrapper tidak di-unwrap; `getContentType` melihat `audioStickerMessage` sebagai tipe konten, bukan `stickerMessage`/`audioMessage`.

### Forward

`generateForwardMessageContent` memakai `normalizeMessageContent`; karena wrapper tidak di-unwrap:

- `key` menjadi `audioStickerMessage`.
- `contextInfo`/`forwardingScore` ditempel ke objek `FutureProofMessage`, yang tidak memiliki field `contextInfo`.
- Wrapper mungkin tetap terbawa, tetapi forwarding metadata berisiko hilang. Ini perlu test eksplisit dan belum diverifikasi.

### Download

`downloadMediaMessage`:

- Memakai `extractMessageContent`, lalu `getContentType`.
- `extractMessageContent` tidak menangani `audioStickerMessage`.
- `assertMediaContent` hanya menerima `documentMessage`, `imageMessage`, `videoMessage`, `audioMessage`, `stickerMessage`; wrapper audio sticker tidak dikenali.
- `downloadContentFromMessage` memerlukan `mediaKey`, `directPath`/`url`, dan `MediaType` untuk HKDF.
- HKDF mapping saat ini: `audio -> Audio`, `sticker -> Image`.
- Apakah audio di dalam sticker memakai key domain `Audio` atau `Image` **belum terverifikasi**. Ini blocker untuk download yang benar.

### Message builder

`src/Utils/messaging/message-builder.ts` hanya menerapkan `viewOnce` untuk image/video. Tidak ada builder audio sticker. Ini bukan blocker Batch 0, tetapi perlu diputuskan sebelum Batch 1a.

## 7. Usulan delta minimal Batch 0 — historical; sudah superseded

Batch 0 sebaiknya dibatasi pada schema dan read/forward plumbing, tanpa send:

1. Regenerate `WAProto` dari extractor yang sudah diverifikasi, setelah review schema drift (`AudioMessage.mediaKeyDomain` dan `caption`).
2. Pastikan generated type memiliki:
   - `Message.audioStickerMessage`
   - `Message.audioStickerPackMessage`
   - `StickerMessage.audioMessage` (`oneof audio`)
3. Tambahkan `audioStickerMessage` dan `audioStickerPackMessage` ke future-proof unwrapping di `normalizeMessageContent` **hanya jika** test decode/forward menunjukkan wrapper aman.
4. Tambahkan mapping tipe media read-only untuk wrapper ke `sticker`/`sticker_pack` jika diperlukan oleh receive/forward.
5. Tambahkan test fixture sintetis:
   - encode/decode `Message.audioStickerMessage` field 134,
   - encode/decode `StickerMessage.audioMessage` field 26,
   - roundtrip wrapper → inner `stickerMessage`,
   - forward mempertahankan wrapper dan metadata.
6. Jangan menambahkan send/download sebelum capture.

## 8. Rencana fixture dan test — historical; sebagian telah diterapkan

Fixture yang dibutuhkan setelah capture tersedia:

- Satu pesan `audioStickerMessage` asli yang sudah di-redact (tanpa JID, media key, token, isi pribadi).
- Satu pesan `audioStickerPackMessage` untuk catatan, bukan Batch 1.
- Raw bytes encoded protobuf untuk memastikan field tag 134/26, bukan hanya objek JS.

Test yang perlu ditambah nanti:

- Decode fixture → `audioStickerMessage.message.stickerMessage.audioMessage`.
- Encode ulang → byte-identical atau field-equivalent.
- `normalizeMessageContent` meng-unwrap wrapper.
- `extractMessageContent`/`assertMediaContent` mengenali audio sticker.
- `generateForwardMessageContent` mempertahankan wrapper dan `contextInfo`.
- `downloadMediaMessage` dengan mock `downloadContentFromMessage`, memverifikasi `MediaType` yang dipakai.
- Negative: audio tanpa `mediaKey`, media key bukan 32 byte, mimetype tidak didukung, size 0, directPath hilang.
- Stanza `mediatype` yang benar untuk wrapper.

## 9. Risiko dan open questions pada 2026-12-04 (historical)

- Apakah `audioStickerMessage.message` selalu berisi `stickerMessage`, atau bisa berisi bentuk lain?
- Apakah audio memakai HKDF `Audio` atau `Image` (sticker)?
- Apakah `mediatype` stanza harus `sticker`, `audio`, atau nilai lain?
- Apakah `audioStickerPackMessage` memerlukan `StickerPackMessage` di dalam wrapper, atau struktur lain?
- Schema drift: `mediaKeyDomain` hilang dari hasil extractor; apakah field dihapus, dipindahkan, atau extractor tidak menangkapnya?
- Forwarding wrapper: apakah `contextInfo` harus berada di `StickerMessage` atau di wrapper?
- Apakah feature ini hanya consumption (receive) dan belum ada send path di WhatsApp Web?
- Apakah server menerima upload audio terpisah atau memerlukan media key yang sama dengan sticker?

## 10. Rekomendasi historis

**Lanjut Batch 0 secara terbatas** untuk schema + decode/read/forward plumbing, karena field dan nomor sudah terverifikasi dari extractor dan bundle terbaru.

**Tunda Batch 1a (send/download)** sampai ada capture sound sticker yang valid. Tanpa capture, kita tidak bisa memastikan:

- nesting payload final,
- media key domain,
- atribut stanza,
- cara upload audio dan sticker,
- perilaku download.

Status pada tanggal snapshot: **schema VERIFIED; wire capture NOT RUN; send implementation NOT READY.** Status terkini ada di bagian akhir dokumen ini.

## Capture 1a — real sound sticker (historical capture, 2026-12-05)

Tanggal capture: **2026-12-05** (mtime `raw.bin`: UTC 15:42:39–15:42:59; lokal WIB 22:42:39–22:42:59).

- **5 capture live** dengan `upsert.type = notify`; **84 capture history sync** dihapus sebelum analisis final.
- Path wrapper terkonfirmasi: `audioStickerMessage.message.stickerMessage.audioMessage`.
- Top-level `Message` pada semua capture: `messageContextInfo`, `audioStickerMessage`.
- Sticker: `image/webp`, animated; canvas dan ukuran bervariasi per capture.
- Audio: `audio/ogg; codecs=opus`; media key 32 byte.
- Download terpisah berhasil untuk audio dan sticker; bukan satu video.
- HKDF terkonfirmasi:
  - audio → **Audio keys**; kandidat `audio` dan `ptt` valid.
  - sticker → **Image keys**; kandidat `sticker` dan `image` valid.
- `ffprobe` audio: **OK** untuk semua capture.
- `STANZA_NOT_CAPTURED`: `socket.log` tidak memuat stanza `message`; atribut stanza masih perlu capture terpisah untuk 1b.
- Tidak ada send/download di repo; capture hanya verifikasi payload.

### Tabel per capture

| Capture | Proto `seconds` | ffprobe audio | WebP animation | Canvas | Sticker bytes | Audio bytes |
|---|---:|---:|---:|---:|---:|---:|
| `1796485359685-714ab844deeb` | 10 | 9.835042 s | 9.833 s (118 frame) | 480×480 | 789902 | 68064 |
| `1796485374391-7da392938b91` | 10 | 9.619500 s | 9.613 s (143 frame) | 240×240 | 277952 | 115993 |
| `1796485375811-adec3b9bb919` | 3 | 2.694521 s | 2.700 s (81 frame) | 400×400 | 459794 | 13549 |
| `1796485378442-4445806bc47a` | 1 | 9.179792 s | 9.134 s (137 frame) | 512×512 | 479046 | 92407 |
| `1796485379460-9471b9dafc18` | 15 | 15.006500 s | 15.000 s (225 frame) | 208×208 | 472118 | 126133 |

Catatan penting:

- Pada capture `1796485378442-4445806bc47a`, `AudioMessage.seconds = 1`, tetapi audio aktual **9.179792 s** dan animasi WebP **9.134 s**. Jadi `AudioMessage.seconds` tidak selalu akurat.
- Durasi animasi WebP dan audio aktual saling cocok (selisih 0.002–0.046 s).
- `StickerMessage.isAnimated = true` pada semua capture. Satu capture (`1796485378442-4445806bc47a`) memiliki `isAiSticker = true`; satu capture lain memiliki `emojis = 🔊`.
- Sticker dan audio dapat didownload terpisah dengan kandidat HKDF yang sesuai; ini menguatkan bahwa payload membawa dua media, bukan satu video.

Status pada waktu capture: **schema VERIFIED; wire capture VERIFIED; stanza attributes NOT CAPTURED; send/download belum diimplementasikan saat itu.** Live send/download kemudian diverifikasi terpisah.

## 1b-receive — normalisasi sound sticker

Sebelum patch:

- `normalizeMessageContent(raw)` mengembalikan wrapper `audioStickerMessage`.
- `downloadMediaMessage` menolak wrapper tersebut dengan Boom: `"audioStickerMessage" message is not a media message`.

Setelah patch:

- `normalizeMessageContent` dan `extractMessageContent` mengembalikan `stickerMessage`.
- Audio tetap tersedia di `stickerMessage.audioMessage`.
- `getMediaType` memetakan `audioStickerMessage` ke `sticker` untuk jalur stanza/receipt.
- `audioStickerPackMessage` sengaja tidak ikut di-unwrap.

Verifikasi:

- Fixture sintetis: normalize → `stickerMessage`, audio nested, `extractMessageContent` → `stickerMessage`, `isRealMessage` bernilai true.
- Capture `1796485379460-9471b9dafc18`:
  - raw `getContentType` = `audioStickerMessage`;
  - normalized dan extract = `stickerMessage`;
  - `stickerMessage.audioMessage` ada dengan mimetype `audio/ogg; codecs=opus`;
  - `isRealMessage` = true.
- Verifikasi memakai fixture dan payload capture, bukan live reconnect.

Download:

- Sticker mengikuti jalur `downloadMediaMessage` standar setelah normalisasi.
- Audio harus diambil dari `stickerMessage.audioMessage` dan memakai **HKDF Audio**, bukan HKDF sticker.
- Download jaringan ulang: **NOT RUN**.

Referensi upstream:

- Normalisasi receive mengikuti Baileys 7.2.1 PR #3064.
- API send `{ sticker, sound }` dari master commit `727dfa9` (12 Des 2026) **belum diimplementasikan** dan belum masuk rilis 7.2.1.

Catatan capture tambahan:

- 5 capture; semua memiliki `messageContextInfo.messageSecret` 32 byte.
- `StickerMessage.width/height` 64×64 di 3 capture dan kosong di 2 capture; canvas asli 208–512.
- `waveform` hanya ada di 2 capture, sepanjang **64 byte biner** (88 karakter base64); tidak konsisten.
- Recipient/client gating belum diverifikasi.

Status pada waktu implementasi 1b-receive: normalization IMPLEMENTED; synthetic test + capture
payload VERIFIED; getMediaType static review only; live reconnect NOT RUN;
network download NOT RUN. Klaim lama “send NOT IMPLEMENTED” telah superseded: lihat Live DM verification.

## 1b-send-core — sticker dengan sound

- API pengiriman: `{ sticker, sound }`.
- Sticker di-upload dengan **Image HKDF**; audio di-upload dengan **Audio HKDF**.
- Hasil dibungkus menjadi `audioStickerMessage.message.stickerMessage.audioMessage`.
- Batas sound: maksimal **1 MB** dan **30 detik**; format **Ogg Opus** saja — MP4/M4A ditolak (pembaruan 2026-12-14: playback MP4/M4A gagal pada client target yang diverifikasi).
- Channel, status, dan bot ditolak sebelum upload.
- Quote sound sticker membuang audio dari sticker yang di-quote; object asli tidak diubah.
- Forward ke status/channel membuang audio; forward ke chat/grup tetap membawa wrapper dan audio.
- `isAnimated` dideteksi otomatis dari header WebP (VP8X animation flag) untuk Buffer, stream, dan file, termasuk stream/file ke channel/newsletter.
- Pada saat core implementation dibuat: unit-test only; live send/playback/stanza attributes belum dijalankan. Status live terkini dicatat pada bagian akhir.
- Referensi master `727dfa9` (belum masuk rilis 7.2.1); perlakukan fitur ini sebagai **experimental**.
- Kombinasi view-once, edit, dan `albumParentKey` belum diuji dan belum dijamin menghasilkan wrapper yang sama.
- Gating channel/status/bot berlaku pada jalur `sendMessage`/`generateWAMessageContent`; `relayMessage` langsung tidak melewati gating tersebut.

Status pada saat core implementation dibuat: IMPLEMENTED; unit tests VERIFIED; channel stream/file
auto-isAnimated VERIFIED by unit test. Klaim lama “live send NOT RUN” dan “playback NOT VERIFIED” telah superseded oleh Live DM verification; keterbatasan stanza dan playback M4A tetap dicatat di sana.

## Live DM verification — 2026-12-13

Pada 2026-12-13, hanya DM test yang digunakan; group, status, dan channel belum diuji live saat itu. Group diuji live pada 2026-12-14 (lihat bagian berikut). Nilai di bawah berasal dari ringkasan live run yang disanitasi. Konfirmasi playback penerima untuk Ogg dan MP4/M4A tiba pada 2026-12-13–14; lihat juga "MP4/M4A playback confirmation — 2026-12-14".

### Ogg Opus

- Payload: `audioStickerMessage.message.stickerMessage.audioMessage`; `isAnimated = true`.
- Audio mimetype: `audio/ogg; codecs=opus`; `seconds = 3`.
- Media key sticker/audio: **32/32 byte**, berbeda.
- `messageContextInfo` tersedia.
- Download sticker dan audio berhasil; SHA-256 serta panjang masing-masing cocok dengan sumber.
- Playback: **VERIFIED / user-reported OK** — ikon speaker **tanpa garis miring** dan audio terdengar setelah tombol audio ditekan.
- Receipt: `RECEIPT_NOT_RECEIVED` dalam jendela harness. Ini bukan bukti pengiriman gagal; playback telah dilaporkan terpisah.

### MP4/M4A

- Sumber terkonversi: AAC, durasi **2.688 s**, ukuran **23,231 byte**, header MP4 `ftyp`.
- Default version `[2,3000,1058448691]`; `CONNECTION_OPEN`.
- Payload: `audioStickerMessage.message.stickerMessage.audioMessage`; `isAnimated = true`.
- Audio mimetype: `audio/mp4`; `seconds = 3` (dibulatkan ke atas dari durasi audio).
- Media key sticker/audio: **32/32 byte**, berbeda; `messageContextInfo` tersedia.
- Download sticker dan audio berhasil; SHA-256 serta panjang masing-masing cocok dengan sumber.
- Harness memiliki satu call site `sendMessage` dan marker `wx` mencegah run ulang; `SEND_MESSAGE_CALLS 1` adalah log harness, bukan penghitung instrumentasi independen.
- Playback: pada 2026-12-13 masih **M4A_PLAYBACK_PENDING**; konfirmasi penerima pada 2026-12-14 menunjukkan playback **GAGAL** — lihat "MP4/M4A playback confirmation — 2026-12-14" di bawah.
- Receipt: `RECEIPT_NOT_RECEIVED` dalam jendela 90 detik. Ini bukan bukti pengiriman gagal.

### MP4/M4A playback confirmation — 2026-12-14

Dua run MP4/M4A dikonfirmasi penerima; keduanya **gagal diputar** di target client:

- **AAC-in-M4A** (`audio/mp4`): penerima melihat ikon speaker bergaris miring dan error **"Tidak bisa memutar suara stiker"** saat tombol audio ditekan. Payload/download run ini VERIFIED (wrapper, media key 32/32, `messageContextInfo`, SHA-256 dan length cocok).
- **Opus-in-MP4** (`audio/mp4`): kegagalan identik dengan error yang sama; ikut bergaris miring. Mengganti codec AAC menjadi Opus di dalam container MP4 **tidak** memperbaiki playback.
- Pola dari ketiga run DM: **Ogg Opus bisa diputar**, sedangkan **AAC-in-MP4 dan Opus-in-MP4 gagal**. Karena codec-nya sudah dibuktikan bukan penyebab tunggal, container MP4/M4A adalah kandidat penyebab utama pada client target ini.
- Batas bukti: ini hasil pada **satu client/device target**, bukan klaim bahwa semua client menolak MP4/M4A. Stanza lengkap run MP4 tetap tidak tertangkap dan feature gating client-server belum sepenuhnya tereliminasi.

### Konsekuensi API — MP4/M4A ditolak

- Sejak 2026-12-14, API sound sticker hanya menerima **Ogg Opus**. Input MP4/M4A (terdeteksi dari header `ftyp` di byte 4–8) ditolak **sebelum upload** dengan Boom status 400: `Sticker sound must be Ogg Opus; MP4/M4A is not supported`.
- Format lain tetap ditolak dengan pesan yang jelas; batas 1 MB dan 30 detik tidak berubah; tidak ada transcoding.
- Rationale: payload MP4/M4A diterima server dan terdownload utuh, tetapi **playback gagal di client target**; menolaknya fail-fast lebih baik daripada mengirim media yang tidak bisa diputar.

### Versi default dan batas bukti stanza

- Default lama `[2,3000,1043857760]`: koneksi ditolak `405`, `location=lla`.
- Default baru `[2,3000,1058448691]`: connect-only berhasil (`PROBE_OPEN`); versi yang sama juga dipakai pada live send M4A di atas. Live send Ogg sebelumnya juga memakai versi fetched `[2,3000,1058448691]`.
- **Stanza: `STANZA_NOT_CAPTURED` (parsial).** Instrumentasi pada run Ogg melihat `type=media`, tetapi tidak menangkap seluruh stanza/atribut secara lengkap. Instrumentasi yang sama juga melihat lima stanza `type=text`; hubungannya tidak cukup untuk menyimpulkan seluruh traffic.
- Harness M4A tidak menangkap stanza. Satu pemanggilan API send bukan bukti bahwa tidak ada aktivitas retry/resend di tingkat protokol; jangan membuat klaim absolut tersebut.

## Group live verification — 2026-12-14 / retest 2026-12-15

Test-only; tidak ada perubahan source/package.

- Default version `[2,3000,1058448691]`; `CONNECTION_OPEN`.
- Grup test dibuat hanya dengan target DM sebagai participant; grup tidak dihapus/di-leave.
- Sumber Ogg Opus: capture `1796485375811-adec3b9bb919`.
- Konteks historis: jendela pengujian 2026-12-14 berlangsung saat terjadi **outage Meta/WhatsApp**; konfirmasi playback penerima tidak diperoleh pada hari itu. Playback grup Ogg kemudian dikonfirmasi pada 2026-12-15 (lihat update di bawah).
- Satu send; marker `send-live-group.started` dengan flag `wx` mencegah run ulang.
- Payload: `audioStickerMessage.message.stickerMessage.audioMessage`; `isAnimated = true`; mimetype `audio/ogg; codecs=opus`; `seconds = 3`; media key sticker/audio **32/32 byte** dan berbeda; `messageContextInfo` tersedia.
- Download sticker dan audio berhasil; SHA-256 dan panjang masing-masing cocok dengan sumber.
- Receipt: `RECEIPT_NOT_RECEIVED` dalam 90 detik.
- `CONNECTION_CLOSED code=0` terjadi setelah `sock.end()`, bukan saat menunggu receipt.
- Playback grup: pada 2026-12-14 masih **GROUP_PLAYBACK_PENDING**; dikonfirmasi **user-reported OK** pada 2026-12-15 di perangkat target.
- Lima baris `Decrypted message with closed session.` berasal dari libsignal; itu warning backlog session closed, bukan error, tanpa JID, dan tidak menghalangi send.
- Tidak ada capture stanza lengkap.

**Batas bukti:** send/payload/download group terverifikasi; playback grup Ogg user-reported OK pada 2026-12-15; ack/receipt dan kesehatan session grup masih terbuka.

### Update 2026-12-15 — group Ogg playback dikonfirmasi

- Perangkat target (penerima) dapat memutar audio sound sticker Ogg di grup: **user-reported OK**.
- Perangkat pengirim masih menampilkan bubble pending untuk pesan lama dan pesan retest, meskipun perangkat target dapat memutar pesan lama. Ini menunjukkan indikator pending di pengirim **bukan bukti kegagalan kirim**.
- Retest satu kiriman:
  - probe read-only menemukan grup test dengan **tepat satu match** setelah bug tipe data harness (`Array.isArray` pada object record) diperbaiki;
  - satu send dilakukan; marker `send-live-group-retest.started` dengan flag `wx` mencegah run ulang;
  - payload `audioStickerMessage.message.stickerMessage.audioMessage` dan download sticker/audio **matched** (SHA-256 dan panjang cocok);
  - **ACK dan RECEIPT tidak teramati dalam 120 detik**.
- Log retest memuat error libsignal `Bad MAC` / `Failed to decrypt message with any known session` dari jalur **penerimaan**. Ini bukan bukti langsung send gagal, tetapi menunjukkan session grup tidak sehat dan perlu diagnosis terpisah.
- MP4/M4A tetap gagal diputar dan tetap ditolak API (lihat bagian MP4/M4A playback confirmation).

## Status matrix terkini

| Jalur | Status |
|---|---|
| DM Ogg Opus | Payload dan download **VERIFIED**; playback **VERIFIED / user-reported OK** |
| DM MP4/M4A | Payload dan download **VERIFIED**; playback **FAILED** pada target client; **rejected by default** (Boom 400 sebelum upload) |
| Group | Payload dan download **VERIFIED**; playback Ogg **user-reported OK**; sender ack/pending anomaly dan Bad MAC session errors belum dijelaskan |
| API sound sticker | Menerima **Ogg Opus** saja; MP4/M4A ditolak sebelum upload dengan Boom 400 |
| Status/channel/bot | Send sound sticker **intentionally rejected** oleh gating; live test tidak dijalankan |
| `audioStickerPackMessage` | **NOT RUN / deferred** |
| Receipt event | **NOT CAPTURED / UNVERIFIED** — tidak ada receipt event di live run DM (Ogg, M4A, dan Opus-in-MP4) maupun group run (2026-12-14 dan retest 2026-12-15); bukan bukti gagal |
| Stanza attributes | **PARTIAL** — hanya `type=media` terlihat pada instrumentasi Ogg; stanza lengkap tidak ditangkap; lima `type=text` juga terlihat; group run juga tidak menangkap stanza lengkap. `mediatype=sticker` belum diverifikasi di level wire dan tidak boleh diklaim dari kode/harness. |
| Default WhatsApp Web version | Versi `1058448691` connect dan dipakai live DM dan group; versi lama `1043857760` ditolak `405` |

Batasan tambahan: kombinasi `viewOnce`, edit, dan `albumParentKey` dengan sound sticker belum diuji. Direct `relayMessage` tidak melewati gating `sendMessage`/`generateWAMessageContent` yang menolak status/channel/bot; jangan anggap kombinasi tersebut atau pengiriman langsung sudah aman/live-verified. Fitur send tetap **experimental**.
