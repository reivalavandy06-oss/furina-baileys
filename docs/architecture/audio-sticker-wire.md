# StickerAudio Wire Fixture & WAProto Verification

Status: **research only** — tidak ada source, test, `WAProto`, package, workflow, atau dokumentasi lain yang diubah.
Tanggal riset: 2026-12-04. Branch: `master`. HEAD: `0288579`.

## 1. Status riset dan ringkasan verdict

Riset ini memverifikasi klaim `StickerAudio` terhadap WhatsApp Web bundle terbaru dan schema hasil extractor resmi repo.

Ringkasan:

- `Message.audioStickerMessage = 134` **ada** di schema WhatsApp Web terbaru dan merupakan `FutureProofMessage`.
- `Message.audioStickerPackMessage = 142` **ada** dan juga `FutureProofMessage`.
- `StickerMessage.audioMessage = 26` **ada**, berada dalam `oneof audio` dan bertipe `Message.AudioMessage`.
- Field-field tersebut **belum ada** di `WAProto/WAProto.proto` repo (versi `2.3000.1029496320`).
- Bundle WhatsApp Web terbaru memetakan `audioStickerMessage` ke `EncMediaType.Sticker` dan `audioStickerPackMessage` ke `EncMediaType.StickerPack`.
- Bundle juga mem-parse `StickerMessage.audioMessage` sebagai `stickerAudio`, dengan validasi mimetype audio, media key 32 byte, direct path, dan ukuran > 0.
- **Wire capture asli belum tersedia.** Bentuk payload final, media key domain, dan atribut stanza belum dapat dinyatakan VERIFIED.
- Verdict: **Batch 0 (schema + read/forward plumbing) layak dilanjutkan secara terbatas. Batch 1a (send/download) belum layak sampai capture tersedia.**

## 2. Fakta schema saat ini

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
| Source JS | `https://static.whatsapp.net/rsrc.php/v4/yk/r/ouYsa_ms9Kg.js` |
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

## 4. Tabel bukti wire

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
| Payload pasti `audioStickerMessage.message.stickerMessage.audioMessage` | **UNVERIFIED** — inferred dari wrapper + parser, bukan capture | Schema + bundle call site |
| Media key domain untuk audio di dalam sticker | **NOT RUN** — tidak ada capture dan schema drift | — |
| Atribut stanza `mediatype`/`type` untuk payload ini | **UNVERIFIED** — bundle hanya memberi mapping EncMediaType | Bundle code |
| `audioStickerPackMessage` wire detail | **NOT RUN** — di luar Batch 1 | — |

**Wire capture asli belum tersedia.** Kalimat resmi:

> **NOT RUN: capture sound sticker belum tersedia.**

## 5. Bentuk wire yang terverifikasi, atau NOT RUN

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

## 6. Implikasi send/receive/forward/download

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

## 7. Usulan delta minimal Batch 0 — jangan diterapkan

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

## 8. Rencana fixture dan test — jangan dibuat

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

## 9. Risiko dan open questions

- Apakah `audioStickerMessage.message` selalu berisi `stickerMessage`, atau bisa berisi bentuk lain?
- Apakah audio memakai HKDF `Audio` atau `Image` (sticker)?
- Apakah `mediatype` stanza harus `sticker`, `audio`, atau nilai lain?
- Apakah `audioStickerPackMessage` memerlukan `StickerPackMessage` di dalam wrapper, atau struktur lain?
- Schema drift: `mediaKeyDomain` hilang dari hasil extractor; apakah field dihapus, dipindahkan, atau extractor tidak menangkapnya?
- Forwarding wrapper: apakah `contextInfo` harus berada di `StickerMessage` atau di wrapper?
- Apakah feature ini hanya consumption (receive) dan belum ada send path di WhatsApp Web?
- Apakah server menerima upload audio terpisah atau memerlukan media key yang sama dengan sticker?

## 10. Rekomendasi

**Lanjut Batch 0 secara terbatas** untuk schema + decode/read/forward plumbing, karena field dan nomor sudah terverifikasi dari extractor dan bundle terbaru.

**Tunda Batch 1a (send/download)** sampai ada capture sound sticker yang valid. Tanpa capture, kita tidak bisa memastikan:

- nesting payload final,
- media key domain,
- atribut stanza,
- cara upload audio dan sticker,
- perilaku download.

Status akhir: **schema VERIFIED; wire capture NOT RUN; send implementation NOT READY.**

## Capture 1a — real sound sticker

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

Status capture: **schema VERIFIED; wire capture VERIFIED; stanza attributes NOT CAPTURED; send/download NOT IMPLEMENTED.**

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

Status 1b-receive: normalization IMPLEMENTED; synthetic test + capture
payload VERIFIED; getMediaType static review only; live reconnect NOT RUN;
network download NOT RUN; send NOT IMPLEMENTED.

## 1b-send-core — sticker dengan sound

- API pengiriman: `{ sticker, sound }`.
- Sticker di-upload dengan **Image HKDF**; audio di-upload dengan **Audio HKDF**.
- Hasil dibungkus menjadi `audioStickerMessage.message.stickerMessage.audioMessage`.
- Batas sound: maksimal **1 MB** dan **30 detik**; format **Ogg Opus** atau **MP4/M4A**.
- Channel, status, dan bot ditolak sebelum upload.
- Quote sound sticker membuang audio dari sticker yang di-quote; object asli tidak diubah.
- Forward ke status/channel membuang audio; forward ke chat/grup tetap membawa wrapper dan audio.
- `isAnimated` dideteksi otomatis dari header WebP (VP8X animation flag) untuk Buffer, stream, dan file, termasuk stream/file ke channel/newsletter.
- Unit test only; live send, playback, dan stanza attributes: **NOT RUN**.
- Referensi master `727dfa9` (belum masuk rilis 7.2.1); perlakukan fitur ini sebagai **experimental**.
- Kombinasi view-once, edit, dan `albumParentKey` belum diuji dan belum dijamin menghasilkan wrapper yang sama.
- Gating channel/status/bot berlaku pada jalur `sendMessage`/`generateWAMessageContent`; `relayMessage` langsung tidak melewati gating tersebut.

Status 1b-send-core: IMPLEMENTED; unit tests VERIFIED; channel stream/file
auto-isAnimated VERIFIED by unit test; live send NOT RUN; stanza attributes
NOT CAPTURED; playback NOT VERIFIED.
