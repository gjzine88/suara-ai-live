# SuaraAI — Live Voice Bahasa Melayu (PWA untuk iPhone 13)

Aplikasi web progresif (PWA) suara AI masa nyata (*Live Voice*) **tanpa had masa sesi**, dibina khas untuk **iPhone 13 (iOS Safari)** dengan **100% Bahasa Melayu**. Tiada *server backend* diperlukan — fail statik sahaja!

## Ciri-Ciri Utama
- **Sesi Unlimited**: Menggunakan `contextWindowCompression` (*sliding window*) + `sessionResumption` automatik apabila server menghantar `GoAway` atau internet bertukar WiFi ↔ 5G.
- **Auto-Tukar Kunci API (Multi-Key Rotation)**: Boleh letak lebih daripada 1 kunci API Gemini (termasuk dari akaun AI Studio berbeza, satu per baris). Jika kunci pertama kena had kuota (`429`), aplikasi automatik tukar ke kunci seterusnya dan teruskan perbualan dengan ringkasan konteks.
- **Alternatif Bila Limit (Mod Sandaran Automatik)**: Apabila semua kunci Gemini penuh, SuaraAI boleh automatik bertukar ke penyedia alternatif (**OpenRouter**, **Groq**, **DeepSeek**, atau **Cloud / Custom OpenAI-compatible**) dengan input suara & suara sintesis Safari iPhone 13 serta bar **Taip**, tanpa kehilangan konteks perbualan.
- **Salin Arahan (Handoff)**: Butang **Arahan** dalam Transkrip, Tetapan, dan kad had kuota menyalin arahan sistem + ringkasan perbualan terakhir supaya mudah disambung terus di akaun kedua AI Studio, Cloud, DeepSeek, atau tab iPhone 13 lain.
- **Ruang 2 AI (Perbincangan Bebas Tanpa Kompas)**: Tekan butang **2 AI** di penjuru atas untuk membuka `arena.html` — dua minda AI (*Ariz* & *Sora*, boleh ubah nama/perwatakan/penyedia) berbincang secara bebas, spontan, dan jujur tanpa dipaksa kembali ke topik asal. Lengkap dengan **Jejak Topik**, **Suara 2 AI** (nada berbeza), **Campak Nota**, dan **Kutip Idea**.
- **100% Bahasa Melayu**: Semua UI, persona (*Kawan Sembang*, *Pembantu Pintar*, *Cikgu / Tutor*, *Pencerita*), dan arahan sistem dioptimumkan untuk Bahasa Melayu yang semula jadi.
- **Dioptimumkan untuk iPhone 13**:
  - Sokongan *safe-area* notch & *home bar* (`viewport-fit=cover`, `100dvh`)
  - `AudioWorklet` *downsampler* automatik (48kHz hardware iPhone → 16kHz PCM16) dengan fallback `ScriptProcessorNode`
  - Main semula audio 24kHz PCM16 dengan *jitter buffer* halus & *barge-in* (boleh menyampuk AI serta-merta)
  - `navigator.audioSession.type = 'play-and-record'` supaya bunyi keluar jelas pada speaker
  - `Wake Lock` supaya skrin iPhone tak padam semasa berbual
  - Mod **Auto (Hands-free)** & **Tekan untuk Cakap (PTT)** untuk tempat bising
- **Transkrip & Teks**: Transkrip masa nyata boleh disalin atau dimuat turun sebagai `.txt`.

---

## Cara Guna di iPhone 13 (Percuma — 2 Minit)

> **Penting**: iPhone Safari **wajib guna link `HTTPS`** untuk benarkan akses mikrofon.

### Langkah 1: Host Percuma (pilih salah satu)
1. **Cloudflare Pages** (Paling laju & percuma):
   - Pergi ke [pages.cloudflare.com](https://pages.cloudflare.com) → Create project → **Upload assets** → muat naik semua fail dalam folder `suara-ai-live/`.
   - Anda terus dapat link `https://nama-projek.pages.dev`.
2. **Netlify Drop** (Paling mudah — *drag & drop*):
   - Pergi ke [app.netlify.com/drop](https://app.netlify.com/drop) → tarik seluruh folder `suara-ai-live/`.
   - Anda terus dapat link `https://...netlify.app`.
3. **GitHub Pages**:
   - Tolak folder ini ke repo GitHub → Settings → Pages → Deploy from branch.

### Langkah 2: Dapatkan Kunci API Gemini Percuma
1. Buka [aistudio.google.com/apikey](https://aistudio.google.com/apikey) di iPhone.
2. Log masuk akaun Google dan tekan **Create API key**.
3. Salin kunci tersebut (boleh buat lebih dari 1 kunci sandaran daripada projek berbeza jika mahu).

### Langkah 3: Pasang di Skrin Utama iPhone 13
1. Buka link `HTTPS` aplikasi anda dalam **Safari**.
2. Tekan ikon **Kongsi (Share)** → **Tambah ke Skrin Utama (Add to Home Screen)**.
3. Buka ikon **SuaraAI** dari Skrin Utama → tampal kunci API → tekan **Butang Hijau** untuk mula berbual!

---

## Fail Projek
- `index.html` — Struktur PWA & UI suara
- `styles.css` — Reka bentuk *obsidian, jade & warm amber*
- `app.js` — Kawalan UI, *fluid orb* 60fps, transkrip & tetapan
- `audio-engine.js` — Enjin audio khas iOS Safari (16kHz in / 24kHz out)
- `pcm-worklet.js` — Pemproses `AudioWorklet` *downsampling*
- `gemini-live.js` — Klien WebSocket `BidiGenerateContent` dengan auto-reconnect, multi-key & kesan had kuota
- `fallback-chat.js` — Enjin Mod Sandaran (OpenRouter, Groq, DeepSeek, Cloud/Custom) + jambatan suara Web Speech & *handoff prompt*
- `manifest.json` & `sw.js` — Sokongan PWA & *offline app shell*
- `icons/` — Ikon PNG untuk iPhone Home Screen

> **Nota Privasi**: Kunci API dan sejarah transkrip disimpan **100% secara tempatan (`localStorage`)** pada iPhone anda sahaja. Tiada pihak ketiga atau server perantara yang menerima kunci anda selain penyedia rasmi yang anda pilih sendiri (`generativelanguage.googleapis.com`, `openrouter.ai`, `api.groq.com`, `api.deepseek.com`, atau endpoint Cloud/Custom anda).
