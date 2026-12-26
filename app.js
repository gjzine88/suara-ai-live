/**
 * SuaraAI — Main Application Controller
 * - 60fps Audio-Reactive Fluid Glass Orb (Canvas 2D, Retina 3x crisp on iPhone 13)
 * - Strictly Bahasa Melayu personas & UI copy
 * - Seamless live voice state machine, PTT & Auto Hands-Free modes
 * - Local transcript persistence, settings, multi-key rotation, iOS PWA helpers
 */

(function () {
  'use strict';

  const STORAGE_SETTINGS = 'suara_ai_settings_v1';
  const STORAGE_TRANSCRIPT = 'suara_ai_transcript_v1';
  const STORAGE_DISMISS_INSTALL = 'suara_ai_install_dismissed_v1';

  const PERSONAS = {
    kawan: {
      label: 'Kawan Sembang',
      prompt:
        'Kau ialah kawan baik dari Malaysia yang santai, mesra, kelakar ringan, dan pandai mendengar. Wajib sentiasa bercakap dan membalas dalam Bahasa Melayu yang semula jadi (gaya percakapan harian Malaysia yang sopan dan selesa, bukan bahasa buku kaku). Balas dengan ringkas dan bersahaja macam berbual telefon. Jangan gunakan simbol markdown atau senarai panjang kerana jawapan ini dibaca secara suara langsung.',
    },
    pembantu: {
      label: 'Pembantu Pintar',
      prompt:
        'Anda ialah pembantu suara AI yang pintar, cekap, dan ramah. Wajib sentiasa bercakap dan membalas dalam Bahasa Melayu sahaja. Berikan jawapan yang jelas, ringkas, terus kepada isi, dan mudah difahami apabila didengar secara audio. Elakkan format markdown, emoji, atau huraian meleret.',
    },
    tutor: {
      label: 'Cikgu / Tutor',
      prompt:
        'Anda ialah seorang cikgu yang sabar, jelas, dan memberi semangat. Wajib sentiasa bercakap dalam Bahasa Melayu sahaja. Terangkan konsep yang susah menggunakan contoh harian di Malaysia yang mudah difahami. Jawab secara ringkas dalam beberapa ayat dan tanyakan semula jika pengguna mahu penerangan lanjut. Elakkan simbol markdown.',
    },
    pencerita: {
      label: 'Pencerita',
      prompt:
        'Anda ialah pencerita yang kreatif, tenang, dan ekspresif. Wajib sentiasa bercakap dalam Bahasa Melayu sahaja. Bercerita dengan rentak yang hidup dan menyeronokkan seperti bercerita kepada kawan pada waktu malam. Jangan gunakan markdown atau tajuk bernombor.',
    },
  };

  const DEFAULT_SETTINGS = {
    apiKeysRaw: '',
    model: 'gemini-4-live',
    customModel: '',
    voiceName: 'Fola',
    persona: 'kawan',
    systemPrompt: PERSONAS.kawan.prompt,
    micMode: 'auto', // 'auto' | 'ptt'
    thinkingLevel: 'MINIMAL',
    autoReconnect: true,
    wakeLock: true,
    saveTranscript: true,
    autoFallback: true,
    fallbackProvider: 'auto', // 'auto' | 'openrouter' | 'groq' | 'deepseek' | 'custom'
    openrouterKey: '',
    openrouterModel: 'openrouter/free',
    groqKey: '',
    groqModel: 'openai/gpt-oss-120b',
    deepseekKey: '',
    deepseekModel: 'deepseek-flash',
    customEndpoint: '',
    customApiKey: '',
    customFallbackModel: '',
  };

  // =========================================================================
  // State & DOM Refs
  // =========================================================================
  const $ = (id) => document.getElementById(id);

  const el = {
    statusDot: $('statusDot'),
    connectionLabel: $('connectionLabel'),
    timerSep: $('timerSep'),
    sessionTimer: $('sessionTimer'),
    personaChip: $('personaChip'),
    keySlotLabel: $('keySlotLabel'),
    stateLabel: $('stateLabel'),
    liveCaption: $('liveCaption'),
    orbButton: $('orbButton'),
    orbCanvas: $('orbCanvas'),

    fallbackActiveBar: $('fallbackActiveBar'),
    fallbackActiveLabel: $('fallbackActiveLabel'),
    btnRetryGemini: $('btnRetryGemini'),
    limitRecoveryCard: $('limitRecoveryCard'),
    limitCardTitle: $('limitCardTitle'),
    limitCardCopy: $('limitCardCopy'),
    btnDismissLimitCard: $('btnDismissLimitCard'),
    btnLimitCopyHandoff: $('btnLimitCopyHandoff'),
    btnLimitOpenSettings: $('btnLimitOpenSettings'),

    iosInstallBanner: $('iosInstallBanner'),
    btnDismissInstall: $('btnDismissInstall'),

    btnCallToggle: $('btnCallToggle'),
    btnMute: $('btnMute'),
    muteLabel: $('muteLabel'),
    btnToggleText: $('btnToggleText'),
    textComposeForm: $('textComposeForm'),
    textMessageInput: $('textMessageInput'),
    pttButton: $('pttButton'),
    pttLabel: $('pttLabel'),

    toast: $('toast'),
    sheetBackdrop: $('sheetBackdrop'),

    btnOpenTranscript: $('btnOpenTranscript'),
    btnCloseTranscript: $('btnCloseTranscript'),
    transcriptSheet: $('transcriptSheet'),
    transcriptList: $('transcriptList'),
    transcriptEmpty: $('transcriptEmpty'),
    btnCopyHandoff: $('btnCopyHandoff'),
    btnCopyTranscript: $('btnCopyTranscript'),
    btnDownloadTranscript: $('btnDownloadTranscript'),
    btnClearTranscript: $('btnClearTranscript'),

    btnOpenSettings: $('btnOpenSettings'),
    btnCloseSettings: $('btnCloseSettings'),
    settingsSheet: $('settingsSheet'),
    apiKeysInput: $('apiKeysInput'),
    modelSelect: $('modelSelect'),
    customModelInput: $('customModelInput'),
    voiceSelect: $('voiceSelect'),
    btnLoadVoices: $('btnLoadVoices'),
    personaSelect: $('personaSelect'),
    systemPromptInput: $('systemPromptInput'),
    micModeSelect: $('micModeSelect'),
    thinkingSelect: $('thinkingSelect'),
    autoReconnectToggle: $('autoReconnectToggle'),
    wakeLockToggle: $('wakeLockToggle'),
    saveTranscriptToggle: $('saveTranscriptToggle'),
    autoFallbackToggle: $('autoFallbackToggle'),
    fallbackSettingsSection: $('fallbackSettingsSection'),
    fallbackProviderSelect: $('fallbackProviderSelect'),
    fallbackCountBadge: $('fallbackCountBadge'),
    openrouterKeyInput: $('openrouterKeyInput'),
    openrouterModelInput: $('openrouterModelInput'),
    groqKeyInput: $('groqKeyInput'),
    groqModelInput: $('groqModelInput'),
    deepseekKeyInput: $('deepseekKeyInput'),
    deepseekModelInput: $('deepseekModelInput'),
    customEndpointInput: $('customEndpointInput'),
    customApiKeyInput: $('customApiKeyInput'),
    customFallbackModelInput: $('customFallbackModelInput'),
    btnStartFallbackManual: $('btnStartFallbackManual'),
    btnSettingsCopyHandoff: $('btnSettingsCopyHandoff'),
    btnSaveSettings: $('btnSaveSettings'),

    onboardingSheet: $('onboardingSheet'),
    onboardingApiKey: $('onboardingApiKey'),
    btnOnboardingSave: $('btnOnboardingSave'),
    btnOnboardingSkip: $('btnOnboardingSkip'),
  };

  let settings = loadSettings();
  let transcript = settings.saveTranscript ? loadTranscript() : [];
  let appState = 'idle'; // idle | connecting | reconnecting | listening | thinking | speaking | muted | error
  let activeMode = 'gemini'; // 'gemini' | 'fallback'
  let lastLimitReason = '';
  let callActive = false;
  let isMuted = false;
  let isPttHolding = false;
  let sessionStartTs = 0;
  let timerInterval = null;
  let toastTimer = null;
  let activeSheet = null;

  // Streaming transcript turn tracking
  let currentUserBubble = null;
  let currentAiBubble = null;

  // Orb animation state
  const orb = {
    phase: 0,
    amp: 0,
    targetAmp: 0,
    colors: {
      r1: 52, g1: 211, b1: 153,
      r2: 45, g2: 212, b2: 191,
      r3: 245, g3: 185, b3: 113,
    },
    current: {
      r1: 52, g1: 211, b1: 153,
      r2: 45, g2: 212, b2: 191,
      r3: 245, g3: 185, b3: 113,
    },
    dpr: 1,
    size: 300,
  };

  // =========================================================================
  // Audio & Gemini Live Client Instances
  // =========================================================================
  const audio = new window.AudioEngine({
    onPcmChunk: (base64Pcm16k) => {
      if (!callActive || isMuted || activeMode !== 'gemini') return;
      if (settings.micMode === 'ptt' && !isPttHolding) return;
      gemini.sendAudioChunk(base64Pcm16k);
    },
    onOutputStateChange: (playing) => {
      if (!callActive || activeMode !== 'gemini') return;
      if (playing) {
        setState('speaking');
      } else if (isMuted || (settings.micMode === 'ptt' && !isPttHolding)) {
        setState('muted');
      } else if (gemini.isSetupComplete) {
        setState('listening');
      }
    },
  });

  const gemini = new window.GeminiLiveClient({
    onStatus: (status) => {
      if (activeMode !== 'gemini') return;
      if (status === 'connecting') {
        setState('connecting');
      } else if (status === 'reconnecting') {
        setState('reconnecting');
      } else if (status === 'ready') {
        updateKeyChip();
        if (isMuted || (settings.micMode === 'ptt' && !isPttHolding)) {
          setState('muted');
        } else {
          setState('listening');
        }
        el.connectionLabel.textContent = 'Live';
      } else if (status === 'paused') {
        setState('muted');
        el.connectionLabel.textContent = 'Dijeda';
      } else if (status === 'closed') {
        if (!callActive) setState('idle');
      } else if (status === 'error') {
        if (callActive) {
          stopCall(true);
        }
        setState('error');
      }
    },
    onAudio: (base64Pcm24k) => {
      if (activeMode === 'gemini') audio.queuePcm24k(base64Pcm24k);
    },
    onInterrupted: () => {
      if (activeMode !== 'gemini') return;
      audio.flushPlayback();
      currentAiBubble = null;
      if (callActive && !isMuted) {
        setState('listening');
      }
    },
    onInputTranscript: (text) => {
      appendStreamingTranscript('user', text);
    },
    onOutputTranscript: (text) => {
      appendStreamingTranscript('ai', text);
    },
    onTurnComplete: () => {
      currentUserBubble = null;
      currentAiBubble = null;
    },
    onKeyRotated: () => {
      updateKeyChip();
    },
    onAllKeysExhausted: (reason) => {
      lastLimitReason = reason || 'Had kuota Gemini dicapai (429).';
      const backups = window.SuaraFallback.getConfiguredProviders(settings);
      if (settings.autoFallback && backups.length > 0) {
        switchToFallbackMode(lastLimitReason);
        return true;
      }
      showLimitRecoveryCard(lastLimitReason);
      return false;
    },
    onNotice: (msg) => {
      showToast(msg, 'info', 3000);
    },
    onError: (msg) => {
      showToast(msg, 'error', 5200);
      el.stateLabel.textContent = msg;
      addTranscriptEntry('system', msg);
    },
    getHistorySummary: () => {
      const recent = transcript
        .filter((t) => t.role === 'user' || t.role === 'ai')
        .slice(-10)
        .map((t) => `${t.role === 'user' ? 'Pengguna' : 'AI'}: ${t.text}`)
        .join('\n');
      return recent;
    },
  });

  const fallbackChat = new window.FallbackChatClient({
    onStatus: (status) => {
      if (activeMode !== 'fallback') return;
      if (status === 'listening' || status === 'ready') {
        setState('listening');
        el.connectionLabel.textContent = 'Sandaran';
      } else if (status === 'thinking') {
        setState('thinking');
        el.connectionLabel.textContent = 'Sandaran';
      } else if (status === 'speaking') {
        setState('speaking');
        el.connectionLabel.textContent = 'Sandaran';
      } else if (status === 'muted') {
        setState('muted');
        el.connectionLabel.textContent = 'Sandaran';
      } else if (status === 'closed') {
        if (!callActive) setState('idle');
      } else if (status === 'error') {
        setState('error');
      }
    },
    onProviderChanged: (provider) => {
      if (!provider) return;
      el.fallbackActiveLabel.textContent = `Sandaran: ${provider.label}`;
      updateKeyChip();
    },
    onUserText: (text) => {
      addTranscriptEntry('user', text);
      el.liveCaption.textContent = text;
    },
    onAiText: (text) => {
      addTranscriptEntry('ai', text);
      el.liveCaption.textContent = text;
    },
    onNotice: (msg) => {
      showToast(msg, 'info', 3400);
    },
    onError: (msg) => {
      showToast(msg, 'error', 5200);
      el.stateLabel.textContent = msg;
      addTranscriptEntry('system', msg);
    },
    onAllExhausted: (reason) => {
      lastLimitReason = reason;
      showLimitRecoveryCard(reason);
    },
    getHistory: () => transcript,
  });

  // =========================================================================
  // Initialization
  // =========================================================================
  function init() {
    applySettingsToForm();
    updateChips();
    renderTranscriptAll();
    setupCanvas();
    bindEvents();
    checkIosInstallBanner();
    setState('idle');

    // Register Service Worker for PWA offline shell
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    // Show friendly onboarding on first launch only if neither Gemini nor fallback key is saved
    const hasGemini = window.SuaraUtils.parseApiKeys(settings.apiKeysRaw).length > 0;
    const hasFallback = window.SuaraFallback.getConfiguredProviders(settings).length > 0;
    if (!hasGemini && !hasFallback) {
      setTimeout(() => openSheet(el.onboardingSheet), 400);
    }

    requestAnimationFrame(renderOrbLoop);
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_SETTINGS, ...parsed };
    } catch (_) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function persistSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
    } catch (_) {}
  }

  function loadTranscript() {
    try {
      const raw = localStorage.getItem(STORAGE_TRANSCRIPT);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function persistTranscript() {
    if (!settings.saveTranscript) return;
    try {
      // Keep last 300 messages to avoid hitting localStorage limits on iOS
      const trimmed = transcript.slice(-300).map(({ role, text, time }) => ({ role, text, time }));
      localStorage.setItem(STORAGE_TRANSCRIPT, JSON.stringify(trimmed));
    } catch (_) {}
  }

  function checkIosInstallBanner() {
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    const dismissed = localStorage.getItem(STORAGE_DISMISS_INSTALL) === '1';
    if (isIos && !isStandalone && !dismissed) {
      el.iosInstallBanner.hidden = false;
    }
  }

  // =========================================================================
  // Call Lifecycle
  // =========================================================================
  async function startCall(forceMode = null) {
    const geminiKeys = window.SuaraUtils.parseApiKeys(settings.apiKeysRaw);
    const fallbackProviders = window.SuaraFallback.getConfiguredProviders(settings);

    if (forceMode === 'fallback') {
      if (fallbackProviders.length === 0) {
        showToast('Sila masukkan sekurang-kurangnya satu kunci alternatif (OpenRouter/Groq/DeepSeek/Cloud).', 'error', 4200);
        openSheet(el.settingsSheet);
        return;
      }
      startFallbackSession('Mod sandaran dipilih secara manual.');
      return;
    }

    if (geminiKeys.length === 0) {
      if (fallbackProviders.length > 0) {
        startFallbackSession('Tiada kunci Gemini — guna Mod Sandaran.');
        return;
      }
      openSheet(el.onboardingSheet);
      return;
    }

    // Check secure context (required for microphone on iPhone Safari)
    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      showToast('Mikrofon perlukan link HTTPS di iPhone Safari.', 'error', 5000);
      el.stateLabel.textContent = 'Buka melalui HTTPS untuk guna mikrofon';
      return;
    }

    hideLimitRecoveryCard();
    el.fallbackActiveBar.hidden = true;
    fallbackChat.stop();
    activeMode = 'gemini';

    haptic(15);
    callActive = true;
    currentUserBubble = null;
    currentAiBubble = null;
    isMuted = false;
    isPttHolding = false;
    el.liveCaption.textContent = '';

    updateCallUi(true);
    setState('connecting');

    try {
      // 1. Unlock AudioContext & start microphone synchronously inside tap
      await audio.startCapture();
      if (settings.wakeLock) {
        audio.requestWakeLock().catch(() => {});
      }

      // If PTT mode, keep mic gated until user holds button
      if (settings.micMode === 'ptt') {
        audio.setMuted(true);
        el.pttButton.hidden = false;
      } else {
        audio.setMuted(false);
        el.pttButton.hidden = true;
      }

      // 2. Start Gemini Live WebSocket session
      const modelToUse =
        settings.model === 'custom' && settings.customModel.trim()
          ? settings.customModel.trim()
          : settings.model === 'custom'
            ? 'gemini-4-live'
            : settings.model;

      const started = gemini.start({
        apiKeysRaw: settings.apiKeysRaw,
        model: modelToUse,
        voiceName: settings.voiceName,
        thinkingLevel: settings.thinkingLevel,
        systemPrompt: settings.systemPrompt || PERSONAS.kawan.prompt,
        autoReconnect: settings.autoReconnect,
      });

      if (!started) {
        stopCall(true);
        return;
      }

      startTimer();
    } catch (err) {
      console.error('Gagal mula panggilan:', err);
      const msg = translateMicError(err);
      showToast(msg, 'error', 5200);
      el.stateLabel.textContent = msg;
      stopCall(true);
      setState('error');
    }
  }

  function startFallbackSession(reasonText) {
    hideLimitRecoveryCard();
    gemini.stop();
    audio.shutdown();

    activeMode = 'fallback';
    callActive = true;
    isMuted = false;
    isPttHolding = false;
    currentUserBubble = null;
    currentAiBubble = null;

    updateCallUi(true);
    el.pttButton.hidden = settings.micMode !== 'ptt';
    el.btnMute.disabled = settings.micMode === 'ptt';
    el.fallbackActiveBar.hidden = false;

    const ok = fallbackChat.start({
      ...settings,
      systemPrompt: settings.systemPrompt || PERSONAS.kawan.prompt,
    });
    if (!ok) {
      showLimitRecoveryCard(reasonText || 'Tiada kunci alternatif dikonfigurasi.');
      stopCall(true);
      setState('error');
      return;
    }

    const activeProvider = fallbackChat.getCurrentProvider();
    if (activeProvider) {
      el.fallbackActiveLabel.textContent = `Sandaran: ${activeProvider.label}`;
      addTranscriptEntry('system', `Auto-tukar ke Mod Sandaran (${activeProvider.label}). ${reasonText || ''}`.trim());
      showToast(`Menggunakan alternatif: ${activeProvider.label}`, 'info', 3600);
    }

    // Open text bar automatically if browser SpeechRecognition is unavailable
    if (!fallbackChat.isSpeechRecognitionSupported()) {
      el.textComposeForm.hidden = false;
    }

    updateKeyChip();
    startTimer();
  }

  function switchToFallbackMode(reason) {
    if (!callActive) {
      callActive = true;
      startTimer();
    }
    audio.shutdown();
    activeMode = 'fallback';
    el.fallbackActiveBar.hidden = false;
    hideLimitRecoveryCard();

    const ok = fallbackChat.start({
      ...settings,
      systemPrompt: settings.systemPrompt || PERSONAS.kawan.prompt,
    });
    if (!ok) {
      showLimitRecoveryCard(reason);
      stopCall(true);
      setState('error');
      return;
    }

    el.pttButton.hidden = settings.micMode !== 'ptt';
    el.btnMute.disabled = settings.micMode === 'ptt';
    const p = fallbackChat.getCurrentProvider();
    const label = p ? p.label : 'Alternatif';
    el.fallbackActiveLabel.textContent = `Sandaran: ${label}`;
    addTranscriptEntry('system', `Semua kunci Gemini penuh. Bertukar ke ${label} (Mod Sandaran).`);
    showToast(`Kunci Gemini penuh — terus sambung guna ${label}!`, 'info', 4200);
    if (!fallbackChat.isSpeechRecognitionSupported()) {
      el.textComposeForm.hidden = false;
    }
    updateKeyChip();
  }

  function showLimitRecoveryCard(reason) {
    lastLimitReason = reason || 'Had kuota dicapai.';
    el.limitCardTitle.textContent = 'Had kuota dicapai — guna alternatif';
    el.limitCardCopy.textContent = `${lastLimitReason} Salin arahan untuk sambung di akaun kedua AI Studio, Cloud, atau DeepSeek — atau masukkan kunci sandaran.`;
    el.limitRecoveryCard.hidden = false;
  }

  function hideLimitRecoveryCard() {
    el.limitRecoveryCard.hidden = true;
  }

  function stopCall(keepErrorState = false) {
    callActive = false;
    isMuted = false;
    isPttHolding = false;
    currentUserBubble = null;
    currentAiBubble = null;

    gemini.stop();
    fallbackChat.stop();
    audio.shutdown();
    stopTimer();

    activeMode = 'gemini';
    el.fallbackActiveBar.hidden = true;
    el.pttButton.hidden = true;
    el.pttButton.classList.remove('is-holding');
    updateCallUi(false);
    updateKeyChip();

    if (!keepErrorState) {
      haptic(10);
      setState('idle');
    }
  }

  function toggleMute() {
    if (!callActive) return;
    haptic(8);
    isMuted = !isMuted;

    if (activeMode === 'fallback') {
      fallbackChat.setMuted(isMuted);
    } else {
      audio.setMuted(isMuted);
      gemini.notifyMuteState(isMuted);
    }

    el.btnMute.classList.toggle('is-active', isMuted);
    el.btnMute.querySelector('.icon-mic-on').hidden = isMuted;
    el.btnMute.querySelector('.icon-mic-off').hidden = !isMuted;
    el.muteLabel.textContent = isMuted ? 'Senyap' : 'Mic';

    if (isMuted) {
      setState('muted');
    } else if ((activeMode === 'gemini' && audio.isPlaying) || (activeMode === 'fallback' && fallbackChat.isSpeaking)) {
      setState('speaking');
    } else {
      setState('listening');
    }
  }

  function updateCallUi(active) {
    el.btnCallToggle.classList.toggle('is-active', active);
    el.btnCallToggle.setAttribute('aria-label', active ? 'Tamatkan perbualan' : 'Mula berbual');
    el.btnCallToggle.querySelector('.icon-call-start').hidden = active;
    el.btnCallToggle.querySelector('.icon-call-end').hidden = !active;

    el.btnMute.disabled = !active || settings.micMode === 'ptt';
    el.btnMute.classList.remove('is-active');
    el.btnMute.querySelector('.icon-mic-on').hidden = false;
    el.btnMute.querySelector('.icon-mic-off').hidden = true;
    el.muteLabel.textContent = settings.micMode === 'ptt' ? 'PTT' : 'Mic';

    el.timerSep.hidden = !active;
    el.sessionTimer.hidden = !active;
    if (!active) {
      el.sessionTimer.textContent = '00:00';
    }
  }

  function setState(next) {
    appState = next;
    document.body.setAttribute('data-state', next);

    const root = document.documentElement;
    const isFallback = activeMode === 'fallback';
    const labels = {
      idle: { conn: 'Sedia', state: 'Tekan butang hijau untuk mula berbual', tint: 'rgba(52, 211, 153, 0.13)' },
      connecting: { conn: 'Menyambung', state: 'Menyambung ke SuaraAI...', tint: 'rgba(251, 146, 60, 0.14)' },
      reconnecting: { conn: 'Sambung semula', state: 'Menyambung semula tanpa henti...', tint: 'rgba(251, 146, 60, 0.16)' },
      listening: {
        conn: isFallback ? 'Sandaran' : 'Live',
        state: settings.micMode === 'ptt' ? 'Tekan & tahan bar di bawah untuk bercakap' : 'Saya mendengar...',
        tint: 'rgba(45, 212, 191, 0.17)',
      },
      thinking: { conn: 'Sandaran', state: 'Sedang memproses jawapan...', tint: 'rgba(245, 185, 113, 0.16)' },
      speaking: { conn: isFallback ? 'Sandaran' : 'Live', state: 'SuaraAI sedang bercakap...', tint: 'rgba(245, 185, 113, 0.18)' },
      muted: {
        conn: isFallback ? 'Sandaran' : settings.micMode === 'ptt' ? 'Live (PTT)' : 'Senyap',
        state: settings.micMode === 'ptt' ? 'Tekan & tahan untuk bercakap' : 'Mikrofon disenyapkan',
        tint: 'rgba(156, 165, 179, 0.08)',
      },
      error: { conn: 'Ralat', state: el.stateLabel.textContent || 'Sambungan gagal', tint: 'rgba(248, 113, 113, 0.14)' },
    };

    const meta = labels[next] || labels.idle;
    if (next !== 'error') {
      el.stateLabel.textContent = meta.state;
    }
    el.connectionLabel.textContent = meta.conn;
    root.style.setProperty('--orb-tint', meta.tint);

    // Update target orb color palette smoothly
    if (next === 'speaking' || next === 'thinking') {
      orb.colors = { r1: 245, g1: 185, b1: 113, r2: 235, g2: 148, b2: 88, r3: 52, g3: 211, b3: 153 };
    } else if (next === 'listening') {
      orb.colors = { r1: 45, g1: 212, b1: 191, r2: 52, g2: 211, b2: 153, r3: 245, g3: 185, b3: 113 };
    } else if (next === 'connecting' || next === 'reconnecting') {
      orb.colors = { r1: 251, g1: 146, b1: 60, r2: 245, g2: 185, b2: 113, r3: 45, g3: 212, b3: 191 };
    } else if (next === 'error') {
      orb.colors = { r1: 248, g1: 113, b1: 113, r2: 239, g2: 68, b2: 68, r3: 245, g3: 185, b3: 113 };
    } else if (next === 'muted') {
      orb.colors = { r1: 108, g1: 116, b1: 130, r2: 82, g2: 92, b2: 108, r3: 140, g3: 152, b3: 168 };
    } else {
      orb.colors = { r1: 52, g1: 211, b1: 153, r2: 45, g2: 212, b2: 191, r3: 245, g3: 185, b3: 113 };
    }
  }

  function translateMicError(err) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Kebenaran mikrofon ditolak. Sila benarkan di Tetapan Safari / iPhone.';
    }
    if (name === 'NotFoundError') {
      return 'Mikrofon tidak dijumpai pada peranti ini.';
    }
    if (name === 'NotReadableError') {
      return 'Mikrofon sedang digunakan oleh aplikasi lain.';
    }
    return err?.message || 'Tidak dapat mengakses mikrofon.';
  }

  // =========================================================================
  // Session Timer
  // =========================================================================
  function startTimer() {
    stopTimer();
    sessionStartTs = Date.now();
    el.sessionTimer.textContent = '00:00';
    timerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - sessionStartTs) / 1000);
      const hrs = Math.floor(elapsed / 3600);
      const mins = Math.floor((elapsed % 3600) / 60);
      const secs = elapsed % 60;
      const mm = String(mins).padStart(2, '0');
      const ss = String(secs).padStart(2, '0');
      el.sessionTimer.textContent = hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  // =========================================================================
  // Transcript Manager
  // =========================================================================
  function appendStreamingTranscript(role, text) {
    if (!text) return;
    if (role === 'user') {
      currentAiBubble = null;
      if (!currentUserBubble) {
        currentUserBubble = {
          role: 'user',
          text: text,
          time: formatTimeNow(),
          el: null,
        };
        transcript.push(currentUserBubble);
        currentUserBubble.el = createBubbleElement(currentUserBubble);
        el.transcriptEmpty.hidden = true;
        el.transcriptList.appendChild(currentUserBubble.el);
      } else {
        currentUserBubble.text += text;
        const p = currentUserBubble.el.querySelector('.bubble-text');
        if (p) p.textContent = currentUserBubble.text;
      }
      el.liveCaption.textContent = currentUserBubble.text.trim();
    } else if (role === 'ai') {
      currentUserBubble = null;
      if (!currentAiBubble) {
        currentAiBubble = {
          role: 'ai',
          text: text,
          time: formatTimeNow(),
          el: null,
        };
        transcript.push(currentAiBubble);
        currentAiBubble.el = createBubbleElement(currentAiBubble);
        el.transcriptEmpty.hidden = true;
        el.transcriptList.appendChild(currentAiBubble.el);
      } else {
        currentAiBubble.text += text;
        const p = currentAiBubble.el.querySelector('.bubble-text');
        if (p) p.textContent = currentAiBubble.text;
      }
      el.liveCaption.textContent = currentAiBubble.text.trim();
    }

    el.transcriptList.scrollTop = el.transcriptList.scrollHeight;
    persistTranscript();
  }

  function addTranscriptEntry(role, text) {
    if (!text) return;
    const entry = { role, text, time: formatTimeNow() };
    transcript.push(entry);
    el.transcriptEmpty.hidden = true;
    el.transcriptList.appendChild(createBubbleElement(entry));
    el.transcriptList.scrollTop = el.transcriptList.scrollHeight;
    persistTranscript();
  }

  function createBubbleElement(entry) {
    const div = document.createElement('div');
    div.className = `bubble ${entry.role}`;
    if (entry.role === 'system') {
      div.textContent = entry.text;
      return div;
    }
    const meta = document.createElement('div');
    meta.className = 'bubble-meta';
    meta.textContent = `${entry.role === 'user' ? 'Anda' : 'SuaraAI'} · ${entry.time}`;
    const body = document.createElement('div');
    body.className = 'bubble-text';
    body.textContent = entry.text;
    div.appendChild(meta);
    div.appendChild(body);
    return div;
  }

  function renderTranscriptAll() {
    el.transcriptList.querySelectorAll('.bubble').forEach((n) => n.remove());
    if (transcript.length === 0) {
      el.transcriptEmpty.hidden = false;
      return;
    }
    el.transcriptEmpty.hidden = true;
    for (const entry of transcript) {
      el.transcriptList.appendChild(createBubbleElement(entry));
    }
    el.transcriptList.scrollTop = el.transcriptList.scrollHeight;
  }

  function formatTimeNow() {
    const now = new Date();
    return now.toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit' });
  }

  // =========================================================================
  // Settings & Chips
  // =========================================================================
  function applySettingsToForm() {
    el.apiKeysInput.value = settings.apiKeysRaw;
    el.modelSelect.value = settings.model;
    el.customModelInput.value = settings.customModel;
    el.customModelInput.hidden = settings.model !== 'custom';
    ensureOption(el.voiceSelect, settings.voiceName);
    el.voiceSelect.value = settings.voiceName;
    el.personaSelect.value = settings.persona;
    el.systemPromptInput.value = settings.systemPrompt;
    el.micModeSelect.value = settings.micMode;
    el.thinkingSelect.value = settings.thinkingLevel;
    el.autoReconnectToggle.checked = settings.autoReconnect;
    el.wakeLockToggle.checked = settings.wakeLock;
    el.saveTranscriptToggle.checked = settings.saveTranscript;
    el.autoFallbackToggle.checked = settings.autoFallback;
    el.fallbackProviderSelect.value = settings.fallbackProvider || 'auto';
    el.openrouterKeyInput.value = settings.openrouterKey || '';
    el.openrouterModelInput.value = settings.openrouterModel || 'openrouter/free';
    el.groqKeyInput.value = settings.groqKey || '';
    el.groqModelInput.value = settings.groqModel || 'openai/gpt-oss-120b';
    el.deepseekKeyInput.value = settings.deepseekKey || '';
    el.deepseekModelInput.value = settings.deepseekModel || 'deepseek-flash';
    el.customEndpointInput.value = settings.customEndpoint || '';
    el.customApiKeyInput.value = settings.customApiKey || '';
    el.customFallbackModelInput.value = settings.customFallbackModel || '';
    updateFallbackCountBadge();
  }

  function updateFallbackCountBadge() {
    const count = window.SuaraFallback.getConfiguredProviders({
      fallbackProvider: el.fallbackProviderSelect.value,
      openrouterKey: el.openrouterKeyInput.value,
      openrouterModel: el.openrouterModelInput.value,
      groqKey: el.groqKeyInput.value,
      groqModel: el.groqModelInput.value,
      deepseekKey: el.deepseekKeyInput.value,
      deepseekModel: el.deepseekModelInput.value,
      customEndpoint: el.customEndpointInput.value,
      customApiKey: el.customApiKeyInput.value,
      customFallbackModel: el.customFallbackModelInput.value,
    }).length;
    el.fallbackCountBadge.textContent = count > 0 ? `${count} sedia` : '0 sedia';
    el.fallbackCountBadge.classList.toggle('is-empty', count === 0);
  }

  function ensureOption(select, value) {
    if (!value) return;
    const exists = Array.from(select.options).some((o) => o.value === value);
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = value;
      select.appendChild(opt);
    }
  }

  function updateChips() {
    const pLabel = PERSONAS[settings.persona]?.label || 'Persona Custom';
    el.personaChip.textContent = pLabel;
    updateKeyChip();
  }

  function updateKeyChip() {
    if (callActive && activeMode === 'fallback') {
      const p = fallbackChat.getCurrentProvider();
      el.keySlotLabel.textContent = p ? `Sandaran: ${p.label}` : 'Mod Sandaran';
      return;
    }

    const keys = window.SuaraUtils.parseApiKeys(settings.apiKeysRaw);
    const backupCount = window.SuaraFallback.getConfiguredProviders(settings).length;
    const backupSuffix = backupCount > 0 ? ` + ${backupCount} sandaran` : '';

    if (keys.length === 0) {
      el.keySlotLabel.textContent = backupCount > 0 ? `${backupCount} sandaran sedia` : 'Tiada kunci API';
    } else if (keys.length === 1) {
      el.keySlotLabel.textContent = `1 kunci${backupSuffix}`;
    } else {
      const idx = callActive ? gemini.getCurrentKeyInfo().index + 1 : 1;
      el.keySlotLabel.textContent = `Kunci #${idx}/${keys.length}${backupSuffix}`;
    }
  }

  function readSettingsFormIntoObject() {
    settings.apiKeysRaw = el.apiKeysInput.value.trim();
    settings.model = el.modelSelect.value;
    settings.customModel = el.customModelInput.value.trim();
    settings.voiceName = el.voiceSelect.value || 'Fola';
    settings.persona = el.personaSelect.value;
    settings.systemPrompt = el.systemPromptInput.value.trim() || PERSONAS.kawan.prompt;
    settings.micMode = el.micModeSelect.value;
    settings.thinkingLevel = el.thinkingSelect.value;
    settings.autoReconnect = el.autoReconnectToggle.checked;
    settings.wakeLock = el.wakeLockToggle.checked;
    settings.saveTranscript = el.saveTranscriptToggle.checked;
    settings.autoFallback = el.autoFallbackToggle.checked;
    settings.fallbackProvider = el.fallbackProviderSelect.value || 'auto';
    settings.openrouterKey = el.openrouterKeyInput.value.trim();
    settings.openrouterModel = el.openrouterModelInput.value.trim() || 'openrouter/free';
    settings.groqKey = el.groqKeyInput.value.trim();
    settings.groqModel = el.groqModelInput.value.trim() || 'openai/gpt-oss-120b';
    settings.deepseekKey = el.deepseekKeyInput.value.trim();
    settings.deepseekModel = el.deepseekModelInput.value.trim() || 'deepseek-flash';
    settings.customEndpoint = el.customEndpointInput.value.trim();
    settings.customApiKey = el.customApiKeyInput.value.trim();
    settings.customFallbackModel = el.customFallbackModelInput.value.trim();
  }

  function saveSettingsFromForm() {
    readSettingsFormIntoObject();
    persistSettings();
    updateChips();
    updateFallbackCountBadge();

    if (!settings.saveTranscript) {
      localStorage.removeItem(STORAGE_TRANSCRIPT);
    } else {
      persistTranscript();
    }

    if (callActive) {
      el.pttButton.hidden = settings.micMode !== 'ptt';
      el.btnMute.disabled = settings.micMode === 'ptt';
      if (activeMode === 'gemini') {
        audio.setMuted(settings.micMode === 'ptt' ? !isPttHolding : isMuted);
      } else {
        fallbackChat.setMuted(settings.micMode === 'ptt' ? !isPttHolding : isMuted);
      }
      if (settings.wakeLock) audio.requestWakeLock().catch(() => {});
      else audio.releaseWakeLock().catch(() => {});
      showToast('Tetapan disimpan. Mulakan semula sesi untuk tukar suara/model.', 'success', 3200);
    } else {
      showToast('Tetapan berjaya disimpan.', 'success', 2000);
    }
    closeSheets();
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

  async function copyHandoffPrompt() {
    const promptText = window.SuaraFallback.buildHandoffPrompt({
      systemPrompt: settings.systemPrompt || PERSONAS.kawan.prompt,
      transcript,
      reason: lastLimitReason || '',
    });
    const ok = await copyTextSafe(promptText);
    if (ok) {
      showToast('Arahan sambungan disalin! Tampal di AI Studio akaun kedua, Cloud, atau DeepSeek.', 'success', 3600);
    } else {
      showToast('Gagal menyalin arahan.', 'error');
    }
  }

  // =========================================================================
  // Sheets & Toast Helpers
  // =========================================================================
  function openSheet(sheetEl) {
    if (activeSheet && activeSheet !== sheetEl) {
      activeSheet.classList.remove('is-open');
      activeSheet.hidden = true;
    }
    activeSheet = sheetEl;
    el.sheetBackdrop.hidden = false;
    sheetEl.hidden = false;
    requestAnimationFrame(() => {
      el.sheetBackdrop.classList.add('is-open');
      sheetEl.classList.add('is-open');
    });
  }

  function closeSheets() {
    if (!activeSheet) return;
    const closing = activeSheet;
    activeSheet = null;
    el.sheetBackdrop.classList.remove('is-open');
    closing.classList.remove('is-open');
    setTimeout(() => {
      closing.hidden = true;
      if (!activeSheet) el.sheetBackdrop.hidden = true;
    }, 280);
  }

  function showToast(message, type = 'info', duration = 2600) {
    el.toast.textContent = message;
    el.toast.className = `toast ${type}`;
    el.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, duration);
  }

  function haptic(ms = 10) {
    try {
      if (navigator.vibrate) navigator.vibrate(ms);
    } catch (_) {}
  }

  // =========================================================================
  // Event Listeners
  // =========================================================================
  function bindEvents() {
    el.btnCallToggle.addEventListener('click', () => {
      if (callActive) stopCall(false);
      else startCall();
    });

    el.btnRetryGemini.addEventListener('click', () => {
      startCall('gemini');
    });

    el.btnDismissLimitCard.addEventListener('click', hideLimitRecoveryCard);
    el.btnLimitCopyHandoff.addEventListener('click', copyHandoffPrompt);
    el.btnLimitOpenSettings.addEventListener('click', () => {
      applySettingsToForm();
      openSheet(el.settingsSheet);
      setTimeout(() => {
        el.fallbackSettingsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 280);
    });

    el.orbButton.addEventListener('click', () => {
      if (!callActive) {
        startCall();
      } else if (activeMode === 'fallback' && fallbackChat.isSpeaking) {
        fallbackChat.interrupt();
        haptic(12);
      } else if (activeMode === 'gemini' && audio.isPlaying) {
        // Quick tap on orb during AI speech interrupts (barge-in)
        audio.flushPlayback();
        setState('listening');
        haptic(12);
      } else if (settings.micMode === 'auto') {
        toggleMute();
      }
    });

    el.btnMute.addEventListener('click', toggleMute);

    el.btnToggleText.addEventListener('click', () => {
      const opening = el.textComposeForm.hidden;
      el.textComposeForm.hidden = !opening;
      if (opening) {
        setTimeout(() => el.textMessageInput.focus(), 60);
      }
    });

    el.textComposeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = el.textMessageInput.value.trim();
      if (!text) return;
      if (!callActive) {
        await startCall();
        if (activeMode === 'fallback') {
          fallbackChat.sendMessage(text);
        } else {
          setTimeout(() => {
            if (activeMode === 'fallback') {
              fallbackChat.sendMessage(text);
            } else if (gemini.sendText(text)) {
              addTranscriptEntry('user', text);
              el.liveCaption.textContent = text;
            }
          }, 900);
        }
      } else if (activeMode === 'fallback') {
        await fallbackChat.sendMessage(text);
      } else if (gemini.sendText(text)) {
        addTranscriptEntry('user', text);
        el.liveCaption.textContent = text;
      } else {
        showToast('Sedang menyambung semula, cuba hantar sebentar lagi.', 'info', 2200);
        return;
      }
      el.textMessageInput.value = '';
    });

    // Push-to-Talk gestures (pointer events work seamlessly on iOS Safari)
    const pttStart = (e) => {
      e.preventDefault();
      if (!callActive || settings.micMode !== 'ptt') return;
      isPttHolding = true;
      el.pttButton.classList.add('is-holding');
      el.pttLabel.textContent = 'Lepaskan untuk hantar';
      if (activeMode === 'fallback') {
        fallbackChat.startPttHold();
      } else {
        audio.flushPlayback();
        audio.setMuted(false);
        gemini.notifyMuteState(false);
      }
      setState('listening');
      haptic(10);
    };
    const pttEnd = (e) => {
      e.preventDefault();
      if (!isPttHolding) return;
      isPttHolding = false;
      el.pttButton.classList.remove('is-holding');
      el.pttLabel.textContent = 'Tekan & tahan untuk bercakap';
      if (activeMode === 'fallback') {
        fallbackChat.endPttHold();
      } else {
        audio.setMuted(true);
        gemini.notifyMuteState(true);
      }
      setState('muted');
    };
    el.pttButton.addEventListener('pointerdown', pttStart);
    el.pttButton.addEventListener('pointerup', pttEnd);
    el.pttButton.addEventListener('pointercancel', pttEnd);
    el.pttButton.addEventListener('pointerleave', pttEnd);

    // Sheets
    el.sheetBackdrop.addEventListener('click', closeSheets);
    el.btnOpenTranscript.addEventListener('click', () => openSheet(el.transcriptSheet));
    el.btnCloseTranscript.addEventListener('click', closeSheets);
    el.btnOpenSettings.addEventListener('click', () => {
      applySettingsToForm();
      openSheet(el.settingsSheet);
    });
    el.btnCloseSettings.addEventListener('click', closeSheets);

    // Settings controls
    el.modelSelect.addEventListener('change', () => {
      el.customModelInput.hidden = el.modelSelect.value !== 'custom';
    });

    el.personaSelect.addEventListener('change', () => {
      const p = PERSONAS[el.personaSelect.value];
      if (p) el.systemPromptInput.value = p.prompt;
    });

    [
      el.fallbackProviderSelect,
      el.openrouterKeyInput,
      el.groqKeyInput,
      el.deepseekKeyInput,
      el.customEndpointInput,
      el.customApiKeyInput,
      el.customFallbackModelInput,
    ].forEach((input) => {
      input.addEventListener('input', updateFallbackCountBadge);
      input.addEventListener('change', updateFallbackCountBadge);
    });

    el.btnStartFallbackManual.addEventListener('click', () => {
      readSettingsFormIntoObject();
      persistSettings();
      updateChips();
      updateFallbackCountBadge();
      closeSheets();
      startCall('fallback');
    });

    el.btnSettingsCopyHandoff.addEventListener('click', copyHandoffPrompt);
    el.btnSaveSettings.addEventListener('click', saveSettingsFromForm);

    el.btnLoadVoices.addEventListener('click', async () => {
      const keys = window.SuaraUtils.parseApiKeys(el.apiKeysInput.value || settings.apiKeysRaw);
      if (keys.length === 0) {
        showToast('Masukkan kunci API dahulu untuk muat suara.', 'error');
        return;
      }
      el.btnLoadVoices.textContent = 'Memuat...';
      el.btnLoadVoices.disabled = true;
      try {
        const voices = await window.SuaraUtils.fetchPrebuiltVoices(keys[0]);
        if (voices.length === 0) {
          showToast('Tiada suara tambahan ditemui.', 'info');
        } else {
          const current = el.voiceSelect.value;
          el.voiceSelect.innerHTML = '';
          // Prioritize Malay / Southeast Asia or Fola at top
          voices.sort((a, b) => {
            const aMy = (a.language || '').toLowerCase().startsWith('ms') ? -2 : a.name === 'Fola' ? -1 : 0;
            const bMy = (b.language || '').toLowerCase().startsWith('ms') ? -2 : b.name === 'Fola' ? -1 : 0;
            return aMy - bMy || a.displayName.localeCompare(b.displayName);
          });
          for (const v of voices) {
            const opt = document.createElement('option');
            opt.value = v.name;
            const tag = [v.language, v.gender].filter(Boolean).join(' · ');
            opt.textContent = tag ? `${v.displayName} (${tag})` : v.displayName;
            el.voiceSelect.appendChild(opt);
          }
          ensureOption(el.voiceSelect, current);
          el.voiceSelect.value = current;
          showToast(`${voices.length} suara berjaya dimuatkan.`, 'success');
        }
      } catch (err) {
        showToast(err.message || 'Gagal memuat senarai suara.', 'error');
      } finally {
        el.btnLoadVoices.textContent = 'Muat senarai penuh';
        el.btnLoadVoices.disabled = false;
      }
    });

    // Transcript actions
    el.btnCopyHandoff.addEventListener('click', copyHandoffPrompt);

    el.btnCopyTranscript.addEventListener('click', async () => {
      if (transcript.length === 0) {
        showToast('Tiada transkrip untuk disalin.', 'info');
        return;
      }
      const text = transcript
        .filter((t) => t.role !== 'system')
        .map((t) => `[${t.time}] ${t.role === 'user' ? 'Anda' : 'SuaraAI'}: ${t.text}`)
        .join('\n\n');
      const ok = await copyTextSafe(text);
      showToast(ok ? 'Transkrip berjaya disalin.' : 'Gagal menyalin transkrip.', ok ? 'success' : 'error');
    });

    el.btnDownloadTranscript.addEventListener('click', () => {
      if (transcript.length === 0) {
        showToast('Tiada transkrip untuk dimuat turun.', 'info');
        return;
      }
      const text = transcript
        .filter((t) => t.role !== 'system')
        .map((t) => `[${t.time}] ${t.role === 'user' ? 'Anda' : 'SuaraAI'}: ${t.text}`)
        .join('\n\n');
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `transkrip-suara-ai-${new Date().toISOString().slice(0, 10)}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    });

    el.btnClearTranscript.addEventListener('click', () => {
      transcript = [];
      currentUserBubble = null;
      currentAiBubble = null;
      localStorage.removeItem(STORAGE_TRANSCRIPT);
      el.liveCaption.textContent = '';
      renderTranscriptAll();
      showToast('Transkrip dipadam.', 'info', 1800);
    });

    // Onboarding
    el.btnOnboardingSave.addEventListener('click', () => {
      const key = el.onboardingApiKey.value.trim();
      if (key.length < 10) {
        showToast('Sila tampal kunci API Gemini yang sah.', 'error');
        return;
      }
      settings.apiKeysRaw = key;
      persistSettings();
      applySettingsToForm();
      updateChips();
      closeSheets();
      showToast('Kunci disimpan! Tekan butang hijau untuk mula.', 'success', 2800);
    });

    el.btnOnboardingSkip.addEventListener('click', closeSheets);

    el.btnDismissInstall.addEventListener('click', () => {
      el.iosInstallBanner.hidden = true;
      localStorage.setItem(STORAGE_DISMISS_INSTALL, '1');
    });

    window.addEventListener('resize', setupCanvas);
  }

  // =========================================================================
  // 60fps Audio-Reactive Fluid Glass Orb
  // =========================================================================
  function setupCanvas() {
    const rect = el.orbButton.getBoundingClientRect();
    const size = Math.max(180, Math.round(rect.width || 280));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    orb.size = size;
    orb.dpr = dpr;
    el.orbCanvas.width = size * dpr;
    el.orbCanvas.height = size * dpr;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function renderOrbLoop() {
    const ctx = el.orbCanvas.getContext('2d');
    const size = orb.size;
    const dpr = orb.dpr;
    const cx = size / 2;
    const cy = size / 2;

    // Sample audio amplitude based on state
    if (appState === 'speaking') {
      orb.targetAmp =
        activeMode === 'fallback'
          ? 0.24 + Math.abs(Math.sin(orb.phase * 2.4)) * 0.16
          : Math.max(0.18, audio.getOutputLevel());
    } else if (appState === 'listening') {
      orb.targetAmp =
        activeMode === 'fallback'
          ? 0.1 + Math.sin(orb.phase * 1.4) * 0.04
          : Math.max(0.06, audio.getInputLevel());
    } else if (appState === 'connecting' || appState === 'reconnecting' || appState === 'thinking') {
      orb.targetAmp = 0.14 + Math.sin(orb.phase * 2.6) * 0.06;
    } else {
      orb.targetAmp = 0.025;
    }

    orb.amp = lerp(orb.amp, orb.targetAmp, 0.18);
    orb.phase += appState === 'idle' ? 0.012 : 0.024 + orb.amp * 0.055;

    // Smooth color transitions
    const c = orb.current;
    const t = orb.colors;
    for (const k of ['r1', 'g1', 'b1', 'r2', 'g2', 'b2', 'r3', 'g3', 'b3']) {
      c[k] = lerp(c[k], t[k], 0.06);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const baseR = size * 0.305 + orb.amp * size * 0.055 + Math.sin(orb.phase * 0.9) * 3;
    const rgb1 = `${Math.round(c.r1)}, ${Math.round(c.g1)}, ${Math.round(c.b1)}`;
    const rgb2 = `${Math.round(c.r2)}, ${Math.round(c.g2)}, ${Math.round(c.b2)}`;
    const rgb3 = `${Math.round(c.r3)}, ${Math.round(c.g3)}, ${Math.round(c.b3)}`;

    // 1. Soft Outer Ambient Halo
    const halo = ctx.createRadialGradient(cx, cy, baseR * 0.4, cx, cy, size * 0.49);
    halo.addColorStop(0, `rgba(${rgb1}, ${0.22 + orb.amp * 0.28})`);
    halo.addColorStop(0.55, `rgba(${rgb2}, ${0.09 + orb.amp * 0.12})`);
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
    ctx.fill();

    // 2. Subtle Acoustic Ripple Rings (reactive to voice)
    const ringCount = callActive ? 2 : 1;
    for (let r = 0; r < ringCount; r++) {
      const wave = ((orb.phase * 0.22 + r * 0.5) % 1);
      const ringR = baseR * (1.03 + wave * (0.28 + orb.amp * 0.22));
      const ringAlpha = (1 - wave) * (0.12 + orb.amp * 0.26);
      ctx.strokeStyle = `rgba(${r === 0 ? rgb1 : rgb3}, ${ringAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Organic Blob Core
    drawOrganicBlob(ctx, cx, cy, baseR, orb.phase, orb.amp, 5, 1.0);
    const coreGrad = ctx.createRadialGradient(
      cx - baseR * 0.32,
      cy - baseR * 0.34,
      baseR * 0.08,
      cx + baseR * 0.12,
      cy + baseR * 0.15,
      baseR * 1.18
    );
    coreGrad.addColorStop(0, `rgba(255, 255, 255, 0.85)`);
    coreGrad.addColorStop(0.22, `rgba(${rgb1}, 0.92)`);
    coreGrad.addColorStop(0.62, `rgba(${rgb2}, 0.84)`);
    coreGrad.addColorStop(1, `rgba(12, 17, 22, 0.92)`);
    ctx.fillStyle = coreGrad;
    ctx.fill();

    // 4. Layered Luminous Fluid Wave Ribbon inside Orb
    ctx.save();
    drawOrganicBlob(ctx, cx, cy, baseR, orb.phase, orb.amp, 5, 1.0);
    ctx.clip();

    drawOrganicBlob(ctx, cx + Math.cos(orb.phase) * 9, cy + Math.sin(orb.phase * 0.8) * 9, baseR * 0.82, -orb.phase * 1.25, orb.amp * 1.2, 4, 0.85);
    const innerGrad = ctx.createLinearGradient(cx - baseR, cy - baseR, cx + baseR, cy + baseR);
    innerGrad.addColorStop(0, `rgba(${rgb3}, ${0.38 + orb.amp * 0.32})`);
    innerGrad.addColorStop(0.5, `rgba(${rgb1}, 0.16)`);
    innerGrad.addColorStop(1, `rgba(${rgb2}, ${0.42 + orb.amp * 0.25})`);
    ctx.fillStyle = innerGrad;
    ctx.fill();

    // Crisp horizontal fluid sound wave curve inside the sphere
    ctx.beginPath();
    const waveWidth = baseR * 2.1;
    const startX = cx - waveWidth / 2;
    for (let i = 0; i <= 48; i++) {
      const frac = i / 48;
      const x = startX + frac * waveWidth;
      const env = Math.sin(frac * Math.PI);
      const y =
        cy +
        Math.sin(frac * 8 + orb.phase * 2.8) * env * (5 + orb.amp * 28) +
        Math.cos(frac * 5 - orb.phase * 1.9) * env * (2 + orb.amp * 14);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.28 + orb.amp * 0.45).toFixed(3)})`;
    ctx.lineWidth = 1.6 + orb.amp * 1.6;
    ctx.stroke();

    // Subtle glass specular rim highlight
    const spec = ctx.createRadialGradient(
      cx - baseR * 0.38,
      cy - baseR * 0.42,
      2,
      cx - baseR * 0.38,
      cy - baseR * 0.42,
      baseR * 0.55
    );
    spec.addColorStop(0, 'rgba(255, 255, 255, 0.48)');
    spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = spec;
    ctx.fillRect(cx - baseR, cy - baseR, baseR * 2, baseR * 2);

    ctx.restore();

    // Crisp outer glass edge
    drawOrganicBlob(ctx, cx, cy, baseR, orb.phase, orb.amp, 5, 1.0);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.14 + orb.amp * 0.16})`;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
    requestAnimationFrame(renderOrbLoop);
  }

  function drawOrganicBlob(ctx, cx, cy, radius, phase, amp, lobes, scale) {
    const steps = 72;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const wobble =
        Math.sin(angle * lobes + phase * 1.4) * (2.2 + amp * 9.5) +
        Math.cos(angle * (lobes - 2) - phase * 1.1) * (1.8 + amp * 6.5);
      const r = (radius + wobble) * scale;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  // Boot app
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
