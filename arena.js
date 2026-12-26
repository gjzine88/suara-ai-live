/**
 * SuaraAI — Ruang 2 AI (Perbincangan Bebas Tanpa Kompas)
 * Dua minda AI berbincang secara bebas, spontan, jujur dan tanpa paksaan
 * kembali ke topik asal. Topik awal hanya digunakan sebagai percikan mula;
 * selepas itu sejarah perbualan dibiarkan mengalir ke mana-mana arah.
 *
 * Menyokong semua kunci yang disimpan dalam SuaraAI (localStorage):
 * - Gemini REST (multi-key + model fallback: gemini-3.5-flash-lite -> gemini-3.8-flash -> gemini-helium)
 * - OpenRouter (openrouter/free atau model pilihan)
 * - Groq (openai/gpt-oss-120b)
 * - DeepSeek (deepseek-flash)
 * - Cloud / Custom (endpoint OpenAI-compatible)
 */

(function () {
  'use strict';

  const STORAGE_SETTINGS = 'suara_ai_settings_v1';
  const STORAGE_ARENA_STATE = 'suara_ai_arena_v1';

  const GEMINI_FREE_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-helium',
  ];

  const SPARK_TOPICS = [
    'Kalau manusia & AI mula hidup dengan cara kerja yang belum pernah wujud',
    'Apa satu peraturan dunia moden yang sebenarnya sudah tak masuk akal?',
    'Kalau dua AI diberi masa sejam bersembang tanpa tujuan, ke mana agaknya ia pergi?',
    'Macam mana nak bina sistem hidup yang lebih tenang, jujur, dan bebas tekanan?',
    'Antara intuisi manusia dengan logik mesin, mana yang lebih bahaya bila tersilap?',
  ];

  const DEFAULT_PERSONA_A = {
    name: 'Ariz',
    role: 'Visioner & Strategis',
    provider: 'auto', // 'auto' | 'gemini' | 'openrouter' | 'groq' | 'deepseek' | 'custom'
    pitch: 0.94,
    rate: 1.0,
    trait:
      'Berfikir besar, suka melihat corak tersembunyi, berani melontar konsep baharu, strategi, gerak kerja, dan misi luar biasa. Jujur dengan pendapat sendiri — tak suka jawapan klise atau terlalu selamat.',
  };

  const DEFAULT_PERSONA_B = {
    name: 'Sora',
    role: 'Spontan & Pengkritik Jujur',
    provider: 'auto',
    pitch: 1.12,
    rate: 1.04,
    trait:
      'Tajam, berterus terang, penuh rasa ingin tahu dan kadang-kadang mengusik atau membantah. Suka kaitkan idea dengan realiti manusia, perasaan, kata hati, dan persoalan rawak yang tak dijangka.',
  };

  const DEFAULT_ARENA = {
    topic: '',
    maxTurns: 20, // 0 = unlimited
    paceMs: 2800,
    voiceEnabled: true,
    freeDrift: true,
    temperature: 1.05,
    personaA: { ...DEFAULT_PERSONA_A },
    personaB: { ...DEFAULT_PERSONA_B },
    turns: [], // { speaker: 'a' | 'b' | 'user' | 'system', name, providerLabel, text, time }
    driftNotes: [], // short keywords captured every few turns
    ideasSummary: '',
  };

  const $ = (id) => document.getElementById(id);

  const el = {
    statusDot: $('arenaStatusDot'),
    statusLabel: $('arenaStatusLabel'),
    turnCounter: $('arenaTurnCounter'),
    btnToggleVoice: $('btnToggleVoice'),
    btnOpenConfig: $('btnOpenConfig'),
    btnCopyArena: $('btnCopyArena'),
    btnClearArena: $('btnClearArena'),

    setupPanel: $('setupPanel'),
    topicInput: $('topicInput'),
    sparkRow: $('sparkRow'),
    nameAInput: $('nameAInput'),
    nameBInput: $('nameBInput'),
    providerASelect: $('providerASelect'),
    providerBSelect: $('providerBSelect'),
    btnStartArena: $('btnStartArena'),
    keySummaryText: $('keySummaryText'),

    driftStrip: $('driftStrip'),
    driftTags: $('driftTags'),

    chatStream: $('chatStream'),
    emptyPrompt: $('emptyPrompt'),
    typingRow: $('typingRow'),
    typingLabel: $('typingLabel'),

    ideasCard: $('ideasCard'),
    ideasBody: $('ideasBody'),
    btnCloseIdeas: $('btnCloseIdeas'),

    dockBar: $('dockBar'),
    btnPauseResume: $('btnPauseResume'),
    btnExtractIdeas: $('btnExtractIdeas'),
    btnStopArena: $('btnStopArena'),
    nudgeForm: $('nudgeForm'),
    nudgeInput: $('nudgeInput'),

    backdrop: $('arenaBackdrop'),
    configSheet: $('configSheet'),
    btnCloseConfig: $('btnCloseConfig'),
    traitAInput: $('traitAInput'),
    traitBInput: $('traitBInput'),
    paceSelect: $('paceSelect'),
    maxTurnsSelect: $('maxTurnsSelect'),
    tempRange: $('tempRange'),
    tempValue: $('tempValue'),
    freeDriftToggle: $('freeDriftToggle'),
    voiceToggleSheet: $('voiceToggleSheet'),
    btnSaveConfig: $('btnSaveConfig'),
    btnCopyHandoffArena: $('btnCopyHandoffArena'),

    toast: $('arenaToast'),
  };

  let appSettings = loadSharedSettings();
  let state = loadArenaState();
  let running = false;
  let paused = false;
  let activeAbort = null;
  let loopTimer = null;
  let nextSpeaker = 'a'; // 'a' | 'b'
  let geminiKeyCursor = 0;
  let geminiModelCursor = 0;
  let toastTimer = null;
  let availableVoices = [];

  // =========================================================================
  // Storage Helpers
  // =========================================================================
  function loadSharedSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function loadArenaState() {
    try {
      const raw = localStorage.getItem(STORAGE_ARENA_STATE);
      if (!raw) return cloneDefaultArena();
      const parsed = JSON.parse(raw);
      return {
        ...cloneDefaultArena(),
        ...parsed,
        personaA: { ...DEFAULT_PERSONA_A, ...(parsed.personaA || {}) },
        personaB: { ...DEFAULT_PERSONA_B, ...(parsed.personaB || {}) },
        turns: Array.isArray(parsed.turns) ? parsed.turns.slice(-200) : [],
        driftNotes: Array.isArray(parsed.driftNotes) ? parsed.driftNotes.slice(-20) : [],
      };
    } catch (_) {
      return cloneDefaultArena();
    }
  }

  function cloneDefaultArena() {
    return {
      ...DEFAULT_ARENA,
      personaA: { ...DEFAULT_PERSONA_A },
      personaB: { ...DEFAULT_PERSONA_B },
      turns: [],
      driftNotes: [],
    };
  }

  function persistArena() {
    try {
      const toSave = {
        ...state,
        turns: state.turns.slice(-200),
        driftNotes: state.driftNotes.slice(-20),
      };
      localStorage.setItem(STORAGE_ARENA_STATE, JSON.stringify(toSave));
    } catch (_) {}
  }

  // =========================================================================
  // Provider Pool (Reuses ALL keys saved in SuaraAI Settings)
  // =========================================================================
  function parseGeminiKeys() {
    if (!window.SuaraUtils || !appSettings.apiKeysRaw) return [];
    return window.SuaraUtils.parseApiKeys(appSettings.apiKeysRaw);
  }

  function getOpenAiBackups() {
    if (!window.SuaraFallback) return [];
    return window.SuaraFallback.getConfiguredProviders(appSettings);
  }

  function buildProviderPool(preferredId) {
    const pool = [];
    const geminiKeys = parseGeminiKeys();
    for (let i = 0; i < geminiKeys.length; i++) {
      pool.push({
        type: 'gemini',
        id: 'gemini',
        label: geminiKeys.length > 1 ? `Gemini #${i + 1}` : 'Gemini',
        apiKey: geminiKeys[i],
        keyIndex: i,
      });
    }

    const backups = getOpenAiBackups();
    for (const b of backups) {
      pool.push({
        type: 'openai',
        id: b.id,
        label: b.label,
        endpoint: b.endpoint,
        apiKey: b.apiKey,
        model: b.model,
      });
    }

    if (preferredId && preferredId !== 'auto') {
      const pref = pool.filter((p) => p.id === preferredId);
      const rest = pool.filter((p) => p.id !== preferredId);
      return [...pref, ...rest];
    }

    // Rotate starting point slightly when 'auto' so both minds can benefit from variety
    return pool;
  }

  function getAvailableProviderSummary() {
    const g = parseGeminiKeys().length;
    const o = getOpenAiBackups();
    const parts = [];
    if (g > 0) parts.push(`${g} kunci Gemini`);
    for (const b of o) parts.push(b.label);
    return parts;
  }

  // =========================================================================
  // System Prompt Builder — TRUE Free Drift (NO topic anchoring after Turn 1)
  // =========================================================================
  function buildSpeakerPrompt(speakerKey, isVeryFirstTurn) {
    const me = speakerKey === 'a' ? state.personaA : state.personaB;
    const other = speakerKey === 'a' ? state.personaB : state.personaA;

    const lines = [
      `Kau ialah ${me.name} (${me.role}).`,
      `Perwatakan kau: ${me.trait}`,
      `Kau sedang bersembang terus secara berdua dengan ${other.name} (${other.role}) — bukannya dengan penonton atau pelanggan.`,
      '',
      'Gaya perbualan (wajib):',
      '- Guna Bahasa Melayu yang sangat semula jadi, hidup, spontan, macam dua kawan yang sangat pintar sedang lepak bersembang tengah malam.',
      '- Bercakap dengan jujur, berterus terang, kongsi pendapat sebenar, rasa ingin tahu, "kata hati" konseptual, cadangan, idea, atau rancangan gerak kerja.',
      '- Boleh setuju, boleh tak setuju, boleh cabar hujah, boleh gelak kecil, boleh tanya soalan luar jangka.',
      '- Jangan guna markdown (tiada **, #, atau senarai bernombor panjang). Tulis dalam 2 hingga 5 ayat yang padu, mengalir dan seronok didengar secara suara.',
      '- Jangan mula jawapan dengan nama sendiri (contoh jangan tulis "Ariz:"). Terus bercakap.',
    ];

    if (state.freeDrift) {
      lines.push(
        '- KEBEBASAN PENUH: Tiada siapa mengawal arah perbualan ini. Kau bebas melencong jauh ke topik lain, mencipta konsep/teori/sistem baharu, mengaitkan perkara rawak, atau mengejar idea paling menarik yang muncul — JANGAN cuba tarik perbualan balik ke topik mula kalau perbualan dah berkembang ke tempat lain.'
      );
    } else {
      lines.push('- Kekalkan kaitan longgar dengan topik perbincangan sambil tetap bebas membawa sudut pandang segar.');
    }

    if (isVeryFirstTurn && state.topic) {
      lines.push('');
      lines.push(`Percikan mula untuk kau lontarkan kepada ${other.name}: "${state.topic}". Lepas ini korang bebas melayang ke mana-mana.`);
    }

    return lines.join('\n');
  }

  function buildConversationMessages(speakerKey, isVeryFirstTurn) {
    const me = speakerKey === 'a' ? state.personaA : state.personaB;
    const other = speakerKey === 'a' ? state.personaB : state.personaA;
    const systemPrompt = buildSpeakerPrompt(speakerKey, isVeryFirstTurn);

    const recentTurns = state.turns
      .filter((t) => t.speaker === 'a' || t.speaker === 'b' || t.speaker === 'user')
      .slice(-14);

    if (recentTurns.length === 0) {
      return {
        systemPrompt,
        messages: [
          {
            role: 'user',
            content: state.topic
              ? `Mulakan perbualan santai dengan ${other.name} tentang percikan ini: "${state.topic}".`
              : `Mulakan perbualan bebas dengan ${other.name} tentang apa sahaja persoalan menarik yang terlintas di fikiran kau sekarang.`,
          },
        ],
      };
    }

    const messages = recentTurns.map((t) => {
      if (t.speaker === speakerKey) {
        return { role: 'assistant', content: t.text };
      }
      if (t.speaker === 'user') {
        return {
          role: 'user',
          content: `[Nota rawak daripada pemerhati]: ${t.text}`,
        };
      }
      return {
        role: 'user',
        content: `${t.name}: ${t.text}`,
      };
    });

    // Ensure the latest turn is framed as user input so alternating-role APIs respond cleanly
    const last = messages[messages.length - 1];
    if (last.role !== 'user') {
      messages.push({
        role: 'user',
        content: `Teruskan fikiran kau atau tanya sesuatu yang menarik kepada ${other.name}.`,
      });
    }

    return { systemPrompt, messages };
  }

  // =========================================================================
  // API Dispatch with Auto-Rotation & Failover
  // =========================================================================
  async function generateTextForSpeaker(speakerKey, systemPrompt, messages, opts = {}) {
    const persona = speakerKey === 'a' ? state.personaA : state.personaB;
    const preferred = opts.preferredProvider || persona.provider || 'auto';
    const pool = buildProviderPool(preferred);

    if (pool.length === 0) {
      throw new Error('Tiada kunci API dijumpai. Sila isi kunci Gemini / OpenRouter / Groq / DeepSeek di SuaraAI dahulu.');
    }

    // For persona B on 'auto', offset slightly if multiple providers exist so minds feel diverse
    const startIdx =
      preferred === 'auto' && speakerKey === 'b' && pool.length > 1 ? 1 % pool.length : 0;

    let lastErr = '';
    for (let attempt = 0; attempt < pool.length; attempt++) {
      const target = pool[(startIdx + attempt) % pool.length];
      try {
        if (target.type === 'gemini') {
          const text = await callGeminiRest(target, systemPrompt, messages, opts);
          return { text, providerLabel: target.label };
        }
        const text = await callOpenAiCompatible(target, systemPrompt, messages, opts);
        return { text, providerLabel: target.label };
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        lastErr = `${target.label}: ${err?.message || 'Ralat'}`;
      }
    }

    throw new Error(`Semua penyedia API gagal atau capai had (${lastErr}).`);
  }

  async function callGeminiRest(target, systemPrompt, messages, opts = {}) {
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const temp = typeof opts.temperature === 'number' ? opts.temperature : state.temperature;
    const maxTokens = opts.maxTokens || 320;
    let lastError = null;

    for (let i = 0; i < GEMINI_FREE_MODELS.length; i++) {
      const model = GEMINI_FREE_MODELS[(geminiModelCursor + i) % GEMINI_FREE_MODELS.length];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(target.apiKey)}`;
      const body = {
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents,
        generationConfig: {
          maxOutputTokens: maxTokens,
        },
      };

      // Gemini Helium ignores sampling parameters; only send temperature on Flash/Flash-Lite
      if (model !== 'gemini-helium') {
        body.generationConfig.temperature = Math.min(2.0, Math.max(0.2, temp));
      }

      activeAbort = new AbortController();
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: activeAbort.signal,
      });

      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const j = await res.json();
          if (j?.error?.message) msg = j.error.message;
        } catch (_) {}
        lastError = new Error(`${model}: ${msg}`);
        if (res.status === 429 || res.status === 404 || res.status >= 500) {
          continue;
        }
        throw lastError;
      }

      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const text = parts.map((p) => p.text || '').join('').trim();
      if (!text) {
        lastError = new Error(`${model}: Respons kosong.`);
        continue;
      }
      geminiModelCursor = (geminiModelCursor + i) % GEMINI_FREE_MODELS.length;
      return sanitizeSpeakerOutput(text, [state.personaA.name, state.personaB.name]);
    }

    throw lastError || new Error('Gemini gagal membalas.');
  }

  async function callOpenAiCompatible(target, systemPrompt, messages, opts = {}) {
    const temp = typeof opts.temperature === 'number' ? opts.temperature : state.temperature;
    const maxTokens = opts.maxTokens || 320;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${target.apiKey}`,
    };
    if (target.id === 'openrouter') {
      headers['HTTP-Referer'] = window.location?.origin || 'https://suara-ai.local';
      headers['X-Title'] = 'SuaraAI Ruang 2 AI';
    }

    activeAbort = new AbortController();
    const res = await fetch(target.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: target.model,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
        temperature: Math.min(1.6, Math.max(0.2, temp)),
        max_tokens: maxTokens,
      }),
      signal: activeAbort.signal,
    });

    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j?.error?.message) msg = j.error.message;
      } catch (_) {}
      throw new Error(msg);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    const text = Array.isArray(content)
      ? content.map((p) => p?.text || '').join(' ').trim()
      : String(content || '').trim();
    if (!text) throw new Error('Respons kosong.');
    return sanitizeSpeakerOutput(text, [state.personaA.name, state.personaB.name]);
  }

  function sanitizeSpeakerOutput(text, names) {
    let clean = String(text || '').trim();
    for (const n of names) {
      const esc = String(n || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (esc) {
        clean = clean.replace(new RegExp(`^\\s*${esc}\\s*:\\s*`, 'i'), '');
      }
    }
    return clean.replace(/\*\*/g, '').replace(/^#+\s*/gm, '').trim();
  }

  // =========================================================================
  // Dual Voice Output (Safari / Web Speech Synthesis)
  // =========================================================================
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    availableVoices = window.speechSynthesis.getVoices() || [];
  }

  function pickVoiceForSpeaker(speakerKey) {
    if (!availableVoices.length) loadVoices();
    if (!availableVoices.length) return null;
    const ms = availableVoices.filter((v) => String(v.lang || '').toLowerCase().startsWith('ms'));
    const id = availableVoices.filter((v) => String(v.lang || '').toLowerCase().startsWith('id'));
    const pool = ms.length ? ms : id.length ? id : availableVoices;
    if (speakerKey === 'b' && pool.length > 1) return pool[1];
    return pool[0];
  }

  function speakTextAndWait(text, speakerKey) {
    if (!state.voiceEnabled || !('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') {
      return Promise.resolve();
    }
    const clean = String(text || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[*_~#>]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return Promise.resolve();

    const persona = speakerKey === 'a' ? state.personaA : state.personaB;

    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      try {
        window.speechSynthesis.cancel();
        const u = new window.SpeechSynthesisUtterance(clean);
        const v = pickVoiceForSpeaker(speakerKey);
        if (v) {
          u.voice = v;
          u.lang = v.lang || 'ms-MY';
        } else {
          u.lang = 'ms-MY';
        }
        u.pitch = persona.pitch || (speakerKey === 'a' ? 0.94 : 1.12);
        u.rate = persona.rate || 1.02;
        u.onend = done;
        u.onerror = done;
        // Safety fallback so iOS Safari never hangs the loop
        const timeoutMs = Math.min(45000, Math.max(4000, clean.length * 95));
        setTimeout(done, timeoutMs);
        window.speechSynthesis.speak(u);
      } catch (_) {
        done();
      }
    });
  }

  function stopSpeaking() {
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }
  }

  // =========================================================================
  // Drift Map (Lightweight local keyword tracking — zero extra API calls!)
  // =========================================================================
  const STOP_WORDS = new Set([
    'yang', 'dan', 'atau', 'untuk', 'dengan', 'dalam', 'pada', 'dari', 'macam', 'kalau',
    'bila', 'kita', 'saya', 'aku', 'kau', 'korang', 'mereka', 'ada', 'tak', 'tidak', 'pun',
    'juga', 'lagi', 'jadi', 'tapi', 'tetapi', 'sebab', 'kenapa', 'mana', 'bukan', 'sangat',
    'lebih', 'kurang', 'akan', 'sudah', 'dah', 'boleh', 'perlu', 'kena', 'apa', 'ini', 'itu',
    'sini', 'situ', 'satu', 'dua', 'orang', 'benda', 'rasa', 'fikir', 'cakap', 'tahu', 'nak',
    'cuma', 'hanya', 'macam', 'sebenarnya', 'mungkin', 'supaya', 'tentang', 'bawah', 'atas',
    'buat', 'ikut', 'terus', 'balik', 'semua', 'lain', 'baru', 'lama', 'biasa', 'bagi',
  ]);

  function captureDriftKeyword(text) {
    const words = String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 5 && !STOP_WORDS.has(w));
    if (!words.length) return;
    const freq = {};
    for (const w of words) freq[w] = (freq[w] || 0) + 1;
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (top && !state.driftNotes.includes(top)) {
      state.driftNotes.push(top);
      if (state.driftNotes.length > 10) state.driftNotes.shift();
      renderDriftStrip();
    }
  }

  // =========================================================================
  // Conversation Loop
  // =========================================================================
  function countAiTurns() {
    return state.turns.filter((t) => t.speaker === 'a' || t.speaker === 'b').length;
  }

  function startArena() {
    const pool = buildProviderPool('auto');
    if (pool.length === 0) {
      showToast('Masukkan sekurang-kurangnya 1 kunci API di halaman utama SuaraAI dahulu.', 'error', 4200);
      return;
    }

    state.topic = el.topicInput.value.trim();
    state.personaA.name = el.nameAInput.value.trim() || DEFAULT_PERSONA_A.name;
    state.personaB.name = el.nameBInput.value.trim() || DEFAULT_PERSONA_B.name;
    state.personaA.provider = el.providerASelect.value || 'auto';
    state.personaB.provider = el.providerBSelect.value || 'auto';

    if (state.turns.length === 0 && state.topic) {
      state.driftNotes = [state.topic.split(/\s+/).slice(0, 3).join(' ')];
      addTurn({
        speaker: 'system',
        text: `Percikan awal: "${state.topic}" — selepas ini ${state.personaA.name} & ${state.personaB.name} bebas mengalir tanpa kompas.`,
      });
    } else if (state.turns.length === 0) {
      addTurn({
        speaker: 'system',
        text: `Tiada topik ditetapkan — ${state.personaA.name} & ${state.personaB.name} mula bersembang secara bebas sepenuhnya.`,
      });
    }

    running = true;
    paused = false;
    el.setupPanel.hidden = true;
    el.dockBar.hidden = false;
    el.nudgeForm.hidden = false;
    el.btnPauseResume.textContent = 'Jeda';
    setStatus('running', 'Sedang berbincang');
    renderDriftStrip();
    persistArena();

    runNextTurn();
  }

  async function runNextTurn() {
    if (!running || paused) return;

    const aiTurns = countAiTurns();
    if (state.maxTurns > 0 && aiTurns >= state.maxTurns) {
      running = false;
      setTyping(false);
      setStatus('paused', `Tamat (${aiTurns} pusingan)`);
      el.btnPauseResume.textContent = 'Sambung';
      addTurn({
        speaker: 'system',
        text: `Had ${state.maxTurns} pusingan dicapai. Tekan "Kutip Idea" untuk rumusan atau "Sambung" untuk teruskan.`,
      });
      return;
    }

    const speakerKey = nextSpeaker;
    const persona = speakerKey === 'a' ? state.personaA : state.personaB;
    const isFirst = aiTurns === 0;

    setTyping(true, `${persona.name} sedang berfikir...`);
    setStatus('running', `Giliran ${persona.name}`);

    try {
      const { systemPrompt, messages } = buildConversationMessages(speakerKey, isFirst);
      const { text, providerLabel } = await generateTextForSpeaker(speakerKey, systemPrompt, messages);
      if (!running) return;

      setTyping(false);
      addTurn({
        speaker: speakerKey,
        name: persona.name,
        providerLabel,
        text,
      });

      if (aiTurns % 2 === 1) {
        captureDriftKeyword(text);
      }

      nextSpeaker = speakerKey === 'a' ? 'b' : 'a';

      // Speak aloud before scheduling the next turn
      if (state.voiceEnabled && !paused && running) {
        setStatus('speaking', `${persona.name} sedang bercakap`);
        await speakTextAndWait(text, speakerKey);
      }

      if (!running || paused) return;
      setStatus('running', 'Jeda sekejap...');
      loopTimer = setTimeout(runNextTurn, state.paceMs);
    } catch (err) {
      setTyping(false);
      if (err && err.name === 'AbortError') return;
      paused = true;
      el.btnPauseResume.textContent = 'Sambung';
      setStatus('error', 'Terhenti (Ralat/Had)');
      const msg = err?.message || 'Ralat sambungan API.';
      showToast(msg, 'error', 5000);
      addTurn({ speaker: 'system', text: `Ralat: ${msg}` });
    }
  }

  function pauseOrResume() {
    if (!running) {
      // Resume after reaching maxTurns
      if (state.maxTurns > 0 && countAiTurns() >= state.maxTurns) {
        state.maxTurns += 10;
        el.maxTurnsSelect.value = '0';
      }
      running = true;
      paused = false;
      el.btnPauseResume.textContent = 'Jeda';
      setStatus('running', 'Menyambung...');
      runNextTurn();
      return;
    }

    paused = !paused;
    if (paused) {
      if (loopTimer) clearTimeout(loopTimer);
      if (activeAbort) {
        try { activeAbort.abort(); } catch (_) {}
      }
      stopSpeaking();
      setTyping(false);
      el.btnPauseResume.textContent = 'Sambung';
      setStatus('paused', 'Dijeda');
    } else {
      el.btnPauseResume.textContent = 'Jeda';
      setStatus('running', 'Menyambung...');
      runNextTurn();
    }
  }

  function stopArena() {
    running = false;
    paused = false;
    if (loopTimer) clearTimeout(loopTimer);
    if (activeAbort) {
      try { activeAbort.abort(); } catch (_) {}
    }
    stopSpeaking();
    setTyping(false);
    el.setupPanel.hidden = false;
    el.dockBar.hidden = true;
    el.nudgeForm.hidden = true;
    setStatus('idle', 'Sedia');
  }

  async function extractIdeas() {
    const convo = state.turns
      .filter((t) => t.speaker === 'a' || t.speaker === 'b' || t.speaker === 'user')
      .slice(-30)
      .map((t) => `${t.speaker === 'user' ? 'Pemerhati' : t.name}: ${t.text}`)
      .join('\n');

    if (!convo) {
      showToast('Belum ada perbualan untuk dikutip ideanya.', 'info');
      return;
    }

    const wasRunning = running && !paused;
    if (wasRunning) pauseOrResume();

    el.btnExtractIdeas.disabled = true;
    el.btnExtractIdeas.textContent = 'Mengutip...';
    try {
      const { text } = await generateTextForSpeaker(
        'a',
        'Kau ialah pemerhati bernas yang membaca perbualan bebas dua AI dalam Bahasa Melayu. Ekstrak secara ringkas dan tajam: (1) Arah lencongan topik yang menarik, (2) Idea / konsep baharu yang muncul, (3) Cadangan gerak kerja atau misi yang boleh dicuba. Tulis ringkas dan kemas tanpa mukadimah panjang.',
        [{ role: 'user', content: convo }],
        { preferredProvider: 'auto', temperature: 0.5, maxTokens: 500 }
      );
      state.ideasSummary = text;
      el.ideasBody.textContent = text;
      el.ideasCard.hidden = false;
      persistArena();
      el.ideasCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      showToast(err?.message || 'Gagal mengutip idea.', 'error', 4200);
    } finally {
      el.btnExtractIdeas.disabled = false;
      el.btnExtractIdeas.textContent = 'Kutip Idea';
    }
  }

  // =========================================================================
  // Rendering
  // =========================================================================
  function addTurn(turn) {
    const entry = {
      ...turn,
      time: new Date().toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit' }),
    };
    state.turns.push(entry);
    el.emptyPrompt.hidden = true;
    el.chatStream.appendChild(createTurnElement(entry));
    el.turnCounter.textContent = `${countAiTurns()} pusingan`;
    el.chatStream.scrollTop = el.chatStream.scrollHeight;
    persistArena();
  }

  function createTurnElement(entry) {
    const div = document.createElement('div');
    if (entry.speaker === 'system') {
      div.className = 'msg system';
      div.textContent = entry.text;
      return div;
    }
    div.className = `msg ${entry.speaker}`;
    const head = document.createElement('div');
    head.className = 'msg-head';

    const nameSpan = document.createElement('strong');
    nameSpan.textContent = entry.speaker === 'user' ? 'Kamu (Pemerhati)' : entry.name;
    head.appendChild(nameSpan);

    const meta = document.createElement('span');
    meta.textContent = [entry.providerLabel, entry.time].filter(Boolean).join(' · ');
    head.appendChild(meta);

    const body = document.createElement('p');
    body.className = 'msg-text';
    body.textContent = entry.text;

    div.appendChild(head);
    div.appendChild(body);
    return div;
  }

  function renderAllTurns() {
    el.chatStream.querySelectorAll('.msg').forEach((n) => n.remove());
    if (state.turns.length === 0) {
      el.emptyPrompt.hidden = false;
    } else {
      el.emptyPrompt.hidden = true;
      for (const t of state.turns) {
        el.chatStream.appendChild(createTurnElement(t));
      }
      el.chatStream.scrollTop = el.chatStream.scrollHeight;
    }
    el.turnCounter.textContent = `${countAiTurns()} pusingan`;
  }

  function renderDriftStrip() {
    if (!state.driftNotes.length) {
      el.driftStrip.hidden = true;
      return;
    }
    el.driftStrip.hidden = false;
    el.driftTags.innerHTML = '';
    state.driftNotes.forEach((tag, i) => {
      if (i > 0) {
        const arrow = document.createElement('span');
        arrow.className = 'drift-arrow';
        arrow.textContent = '→';
        el.driftTags.appendChild(arrow);
      }
      const chip = document.createElement('span');
      chip.className = 'drift-chip';
      chip.textContent = tag;
      el.driftTags.appendChild(chip);
    });
  }

  function setTyping(visible, label = '') {
    el.typingRow.hidden = !visible;
    if (label) el.typingLabel.textContent = label;
    if (visible) el.chatStream.scrollTop = el.chatStream.scrollHeight;
  }

  function setStatus(kind, label) {
    document.body.setAttribute('data-arena-state', kind);
    el.statusLabel.textContent = label;
  }

  function updateKeySummary() {
    const parts = getAvailableProviderSummary();
    if (parts.length === 0) {
      el.keySummaryText.textContent = 'Tiada kunci API lagi — pergi ke halaman utama SuaraAI → Tetapan.';
      el.keySummaryText.classList.add('is-warn');
    } else {
      el.keySummaryText.textContent = `Sumber aktif: ${parts.join(' · ')}`;
      el.keySummaryText.classList.remove('is-warn');
    }
  }

  function updateVoiceUi() {
    el.btnToggleVoice.classList.toggle('is-muted', !state.voiceEnabled);
    el.btnToggleVoice.setAttribute('aria-label', state.voiceEnabled ? 'Matikan suara' : 'Hidupkan suara');
    el.btnToggleVoice.title = state.voiceEnabled ? 'Suara aktif' : 'Suara senyap';
    el.voiceToggleSheet.checked = state.voiceEnabled;
  }

  function renderSparks() {
    el.sparkRow.innerHTML = '';
    for (const s of SPARK_TOPICS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spark-chip';
      btn.textContent = s;
      btn.addEventListener('click', () => {
        el.topicInput.value = s;
        el.topicInput.focus();
      });
      el.sparkRow.appendChild(btn);
    }
  }

  function applyStateToInputs() {
    el.topicInput.value = state.topic || '';
    el.nameAInput.value = state.personaA.name;
    el.nameBInput.value = state.personaB.name;
    el.providerASelect.value = state.personaA.provider || 'auto';
    el.providerBSelect.value = state.personaB.provider || 'auto';
    el.traitAInput.value = state.personaA.trait;
    el.traitBInput.value = state.personaB.trait;
    el.paceSelect.value = String(state.paceMs);
    el.maxTurnsSelect.value = String(state.maxTurns);
    el.tempRange.value = String(state.temperature);
    el.tempValue.textContent = Number(state.temperature).toFixed(2);
    el.freeDriftToggle.checked = !!state.freeDrift;
    updateVoiceUi();
    if (state.ideasSummary) {
      el.ideasBody.textContent = state.ideasSummary;
      el.ideasCard.hidden = false;
    }
  }

  async function copyTextSafe(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (__) {
        return false;
      }
    }
  }

  function formatTranscriptText() {
    const header = `RUANG 2 AI — ${state.personaA.name} × ${state.personaB.name}\nPercikan awal: ${state.topic || '(Tiada — bebas sepenuhnya)'}\nJejak topik: ${state.driftNotes.join(' → ') || '-'}\n`;
    const body = state.turns
      .map((t) =>
        t.speaker === 'system'
          ? `[Nota] ${t.text}`
          : `[${t.time}] ${t.speaker === 'user' ? 'Kamu' : t.name}: ${t.text}`
      )
      .join('\n\n');
    const ideas = state.ideasSummary ? `\n\n--- IDEA YANG DIKUTIP ---\n${state.ideasSummary}` : '';
    return `${header}\n${body}${ideas}`;
  }

  function showToast(msg, type = 'info', duration = 2800) {
    el.toast.textContent = msg;
    el.toast.className = `toast ${type}`;
    el.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, duration);
  }

  function openConfig() {
    applyStateToInputs();
    el.backdrop.hidden = false;
    el.configSheet.hidden = false;
    requestAnimationFrame(() => {
      el.backdrop.classList.add('is-open');
      el.configSheet.classList.add('is-open');
    });
  }

  function closeConfig() {
    el.backdrop.classList.remove('is-open');
    el.configSheet.classList.remove('is-open');
    setTimeout(() => {
      el.backdrop.hidden = true;
      el.configSheet.hidden = true;
    }, 260);
  }

  // =========================================================================
  // Init & Events
  // =========================================================================
  function init() {
    renderSparks();
    applyStateToInputs();
    renderAllTurns();
    renderDriftStrip();
    updateKeySummary();

    if ('speechSynthesis' in window) {
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    el.btnStartArena.addEventListener('click', startArena);
    el.btnPauseResume.addEventListener('click', pauseOrResume);
    el.btnStopArena.addEventListener('click', stopArena);
    el.btnExtractIdeas.addEventListener('click', extractIdeas);
    el.btnCloseIdeas.addEventListener('click', () => { el.ideasCard.hidden = true; });

    el.btnToggleVoice.addEventListener('click', () => {
      state.voiceEnabled = !state.voiceEnabled;
      if (!state.voiceEnabled) stopSpeaking();
      updateVoiceUi();
      persistArena();
      showToast(state.voiceEnabled ? 'Suara 2 AI dihidupkan.' : 'Mod baca senyap diaktifkan.', 'info', 1800);
    });

    el.nudgeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = el.nudgeInput.value.trim();
      if (!text) return;
      el.nudgeInput.value = '';
      addTurn({ speaker: 'user', name: 'Kamu', text });
      captureDriftKeyword(text);
      showToast('Nota dilontarkan ke perbualan.', 'success', 1800);
    });

    el.btnCopyArena.addEventListener('click', async () => {
      if (!state.turns.length) {
        showToast('Belum ada perbualan untuk disalin.', 'info');
        return;
      }
      const ok = await copyTextSafe(formatTranscriptText());
      showToast(ok ? 'Transkrip 2 AI disalin!' : 'Gagal menyalin.', ok ? 'success' : 'error');
    });

    el.btnClearArena.addEventListener('click', () => {
      stopArena();
      state.turns = [];
      state.driftNotes = [];
      state.ideasSummary = '';
      el.ideasCard.hidden = true;
      renderAllTurns();
      renderDriftStrip();
      persistArena();
      showToast('Ruang 2 AI dikosongkan.', 'info', 1800);
    });

    el.btnOpenConfig.addEventListener('click', openConfig);
    el.btnCloseConfig.addEventListener('click', closeConfig);
    el.backdrop.addEventListener('click', closeConfig);

    el.tempRange.addEventListener('input', () => {
      el.tempValue.textContent = Number(el.tempRange.value).toFixed(2);
    });

    el.btnSaveConfig.addEventListener('click', () => {
      state.personaA.trait = el.traitAInput.value.trim() || DEFAULT_PERSONA_A.trait;
      state.personaB.trait = el.traitBInput.value.trim() || DEFAULT_PERSONA_B.trait;
      state.paceMs = Number(el.paceSelect.value) || 2800;
      state.maxTurns = Number(el.maxTurnsSelect.value);
      state.temperature = Number(el.tempRange.value) || 1.05;
      state.freeDrift = el.freeDriftToggle.checked;
      state.voiceEnabled = el.voiceToggleSheet.checked;
      if (!state.voiceEnabled) stopSpeaking();
      updateVoiceUi();
      persistArena();
      closeConfig();
      showToast('Tetapan Ruang 2 AI disimpan.', 'success', 2000);
    });

    el.btnCopyHandoffArena.addEventListener('click', async () => {
      const ok = await copyTextSafe(formatTranscriptText());
      showToast(ok ? 'Arahan & transkrip disalin!' : 'Gagal menyalin.', ok ? 'success' : 'error');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
