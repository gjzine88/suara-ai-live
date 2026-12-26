/**
 * SuaraAI — Gemini Live WebSocket Client (BidiGenerateContent v1beta)
 * Features for "Unlimited" live voice reliability:
 * - contextWindowCompression: { slidingWindow: {} } (unlimited context)
 * - sessionResumption handle tracking & auto-reconnect on GoAway / network drops
 * - Automatic context seeding fallback if a resumption handle expires
 * - Multi-API-key rotation on quota/rate-limit errors (429 / RESOURCE_EXHAUSTED)
 * - 120s client inactivity timeout guard (auto-pauses cleanly on long mute)
 * - Real-time input & output transcriptions
 */

(function (global) {
  'use strict';

  const WS_BASE =
    'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

  function parseApiKeys(raw) {
    if (!raw) return [];
    return String(raw)
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 10);
  }

  function isQuotaOrAuthError(message) {
    const m = (message || '').toLowerCase();
    return (
      m.includes('quota') ||
      m.includes('rate limit') ||
      m.includes('resource_exhausted') ||
      m.includes('429') ||
      m.includes('exceeded') ||
      m.includes('billing') ||
      m.includes('api key not valid') ||
      m.includes('api_key_invalid') ||
      m.includes('unauthenticated') ||
      m.includes('permission denied') ||
      m.includes('401') ||
      m.includes('403')
    );
  }

  async function fetchPrebuiltVoices(apiKey) {
    const cleanKey = (apiKey || '').trim();
    if (!cleanKey) throw new Error('Sila masukkan kunci API dahulu.');
    const url = `https://generativelanguage.googleapis.com/v1beta/voices?type=prebuilt&key=${encodeURIComponent(cleanKey)}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Gagal memuat suara (HTTP ${res.status}).`);
    }
    const data = await res.json();
    const list = Array.isArray(data.voices) ? data.voices : [];
    return list
      .map((v) => ({
        name: v.name || v.id || v.voiceName || '',
        displayName: v.displayName || v.name || v.id || '',
        language: v.languageCode || v.language || '',
        gender: v.gender || '',
      }))
      .filter((v) => v.name);
  }

  class GeminiLiveClient {
    constructor(callbacks = {}) {
      this.cb = {
        onStatus: callbacks.onStatus || (() => {}), // 'connecting' | 'ready' | 'reconnecting' | 'paused' | 'closed' | 'error'
        onAudio: callbacks.onAudio || (() => {}), // (base64Pcm24k)
        onInterrupted: callbacks.onInterrupted || (() => {}),
        onInputTranscript: callbacks.onInputTranscript || (() => {}), // (text, isFinal)
        onOutputTranscript: callbacks.onOutputTranscript || (() => {}), // (text)
        onTurnComplete: callbacks.onTurnComplete || (() => {}),
        onKeyRotated: callbacks.onKeyRotated || (() => {}), // (newIndex, total)
        onAllKeysExhausted: callbacks.onAllKeysExhausted || (() => {}), // (reasonMalay)
        onNotice: callbacks.onNotice || (() => {}), // (messageMalay)
        onError: callbacks.onError || (() => {}), // (messageMalay)
        getHistorySummary: callbacks.getHistorySummary || (() => ''),
      };

      this.ws = null;
      this.config = null;
      this.keys = [];
      this.keyIndex = 0;
      this.keysTriedThisCycle = 0;

      this.isSessionActive = false;
      this.isSetupComplete = false;
      this.intentionalClose = false;
      this.isPausedIdle = false;

      this.resumptionHandle = null;
      this.reconnectAttempts = 0;
      this.reconnectTimer = null;
      this.goAwayTimer = null;
      this.idlePauseTimer = null;
      this.lastActivityAt = 0;
      this.didFallbackFresh = false;
      this.keepAliveTimer = null;
    }

    getCurrentKeyInfo() {
      return {
        index: this.keyIndex,
        total: this.keys.length,
        key: this.keys[this.keyIndex] || '',
      };
    }

    start(config) {
      this.config = config;
      this.keys = parseApiKeys(config.apiKeysRaw);
      if (this.keys.length === 0) {
        this.cb.onError('Tiada kunci API Gemini. Sila masukkan di Tetapan.');
        this.cb.onStatus('error');
        return false;
      }

      this.keyIndex = Math.min(this.keyIndex, this.keys.length - 1);
      this.keysTriedThisCycle = 0;
      this.isSessionActive = true;
      this.intentionalClose = false;
      this.isPausedIdle = false;
      this.reconnectAttempts = 0;
      this.resumptionHandle = null;
      this.didFallbackFresh = false;

      this._connect(false);
      return true;
    }

    _connect(isReconnect) {
      this._clearTimers();
      if (!this.isSessionActive) return;

      const apiKey = this.keys[this.keyIndex];
      if (!apiKey) {
        this.cb.onError('Kunci API tidak sah.');
        this.stop();
        return;
      }

      this.isSetupComplete = false;
      this.cb.onStatus(isReconnect ? 'reconnecting' : 'connecting');

      const wsUrl = `${WS_BASE}?key=${encodeURIComponent(apiKey)}`;
      let socket;
      try {
        socket = new WebSocket(wsUrl);
      } catch (err) {
        this._scheduleReconnect('Gagal membuka sambungan WebSocket.');
        return;
      }

      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) {
          socket.close(1000, 'Stale');
          return;
        }
        this.lastActivityAt = Date.now();
        this._sendSetup();
      };

      socket.onmessage = async (event) => {
        if (this.ws !== socket) return;
        let text;
        if (typeof event.data === 'string') {
          text = event.data;
        } else if (event.data instanceof Blob) {
          text = await event.data.text();
        } else {
          return;
        }
        this._handleServerMessage(text);
      };

      socket.onerror = () => {
        // Detailed reason arrives in onclose
      };

      socket.onclose = (event) => {
        if (this.ws !== socket) return;
        this.ws = null;
        this.isSetupComplete = false;
        this._clearTimers();

        if (this.intentionalClose || !this.isSessionActive) {
          this.cb.onStatus('closed');
          return;
        }

        if (this.isPausedIdle) {
          this.cb.onStatus('paused');
          return;
        }

        const reason = event.reason || '';
        const reasonLower = reason.toLowerCase();
        const code = event.code;
        const isInactivity = code === 1008 && reasonLower.includes('inactivity');
        const isQuotaErr = isQuotaOrAuthError(reason);

        // If resumption handle was rejected during setup, retry fresh with summary context
        if (
          !this.isSetupComplete &&
          this.resumptionHandle &&
          (code === 1003 || code === 1007 || code === 1008 || code === 1011 || reasonLower.includes('handle') || reasonLower.includes('resum'))
        ) {
          this.resumptionHandle = null;
          this.didFallbackFresh = true;
          this.cb.onNotice('Menyambung sesi baharu dengan ringkasan perbualan...');
          this._connect(true);
          return;
        }

        // Handle quota / invalid key rotation when multiple keys exist
        if (
          !isInactivity &&
          this.keys.length > 1 &&
          (isQuotaErr || (code === 1008 && !reasonLower.includes('handle'))) &&
          this.keysTriedThisCycle < this.keys.length - 1
        ) {
          this._rotateKeyAndReconnect(reason || `Kod ${code}`);
          return;
        }

        // All Gemini keys exhausted (or single key hit quota/auth limit)
        if (!isInactivity && (isQuotaErr || (code === 1008 && this.keysTriedThisCycle >= this.keys.length - 1))) {
          const formatted = this._formatErrorMalay(code, reason);
          this.isSessionActive = false;
          const handledByFallback = this.cb.onAllKeysExhausted(formatted);
          if (!handledByFallback) {
            this.cb.onError(formatted);
            this.cb.onStatus('error');
          }
          return;
        }

        // Normal clean server close (e.g. after GoAway)
        if (code === 1000 && this.config.autoReconnect) {
          this.reconnectAttempts = 0;
          this._connect(true);
          return;
        }

        if (code === 1007 && !reasonLower.includes('handle')) {
          this.cb.onError(this._formatErrorMalay(code, reason));
          this.isSessionActive = false;
          this.cb.onStatus('error');
          return;
        }

        if (!this.config.autoReconnect) {
          this.cb.onError(this._formatErrorMalay(code, reason));
          this.isSessionActive = false;
          this.cb.onStatus('error');
          return;
        }

        this._scheduleReconnect(this._formatErrorMalay(code, reason));
      };
    }

    _sendSetup() {
      const model = (this.config.model || 'gemini-4-live').trim();
      const voiceName = (this.config.voiceName || 'Fola').trim();
      const thinkingLevel = (this.config.thinkingLevel || 'MINIMAL').toUpperCase();

      const generationConfig = {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
      };

      // Omit thinkingConfig for MINIMAL (lowest latency default across models)
      if (thinkingLevel && thinkingLevel !== 'MINIMAL') {
        generationConfig.thinkingConfig = {
          thinkingLevel,
        };
      }

      const setup = {
        model: model.startsWith('models/') ? model : `models/${model}`,
        generationConfig,
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: {
          parts: [{ text: this.config.systemPrompt }],
        },
      };

      // Enable unlimited duration via sliding-window context compression & session resumption
      if (this.config.autoReconnect) {
        setup.contextWindowCompression = {
          slidingWindow: {},
        };
        // Note: Do NOT set transparent: true (rejected on gemini-live-1)
        setup.sessionResumption = this.resumptionHandle
          ? { handle: this.resumptionHandle }
          : {};
      }

      this._sendJson({ setup });
    }

    _handleServerMessage(rawText) {
      let msg;
      try {
        msg = JSON.parse(rawText);
      } catch (_) {
        return;
      }

      if (msg.setupComplete) {
        this.isSetupComplete = true;
        this.reconnectAttempts = 0;
        this.keysTriedThisCycle = 0;
        this.lastActivityAt = Date.now();
        this.cb.onStatus('ready');

        // If we fell back to a fresh session mid-conversation, quietly seed recent context
        if (this.didFallbackFresh) {
          this.didFallbackFresh = false;
          const summary = this.cb.getHistorySummary();
          if (summary) {
            this._sendJson({
              clientContent: {
                turns: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `Ini ringkasan perbualan kita tadi supaya kau ingat konteks (jangan ulang semula, teruskan perbualan seperti biasa dalam Bahasa Melayu):\n${summary}`,
                      },
                    ],
                  },
                ],
                turnComplete: false,
              },
            });
          }
        }
        return;
      }

      if (msg.sessionResumptionUpdate) {
        const upd = msg.sessionResumptionUpdate;
        if (upd.resumable && upd.newHandle) {
          this.resumptionHandle = upd.newHandle;
        }
        return;
      }

      if (msg.goAway) {
        // Server will close connection soon (~57 min on gemini-4-live/gemini-live-1).
        // Gracefully reconnect using saved sessionResumption handle before it cuts off!
        if (this.config.autoReconnect && this.isSessionActive) {
          this.cb.onNotice('Menyegar semula sambungan secara automatik (tanpa had)...');
          this.goAwayTimer = setTimeout(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
              this.ws.close(1000, 'GoAway auto-reconnect');
            }
          }, 800);
        }
        return;
      }

      const sc = msg.serverContent;
      if (!sc) return;

      if (sc.interrupted) {
        this.cb.onInterrupted();
      }

      if (sc.inputTranscription && typeof sc.inputTranscription.text === 'string') {
        this.cb.onInputTranscript(sc.inputTranscription.text);
      }

      if (sc.outputTranscription && typeof sc.outputTranscription.text === 'string') {
        this.cb.onOutputTranscript(sc.outputTranscription.text);
      }

      if (sc.modelTurn && Array.isArray(sc.modelTurn.parts)) {
        for (const part of sc.modelTurn.parts) {
          if (part.inlineData && part.inlineData.data) {
            const mime = part.inlineData.mimeType || '';
            if (!mime || mime.startsWith('audio/pcm') || mime.startsWith('audio/')) {
              this.lastActivityAt = Date.now();
              this.cb.onAudio(part.inlineData.data);
            }
          }
        }
      }

      if (sc.turnComplete || sc.generationComplete) {
        this.cb.onTurnComplete();
      }
    }

    sendAudioChunk(base64Pcm16k) {
      if (!this.isSetupComplete || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this.lastActivityAt = Date.now();
      this._sendJson({
        realtimeInput: {
          audio: {
            data: base64Pcm16k,
            mimeType: 'audio/pcm;rate=16000',
          },
        },
      });
    }

    sendAudioStreamEnd() {
      if (!this.isSetupComplete || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this._sendJson({
        realtimeInput: {
          audioStreamEnd: true,
        },
      });
    }

    sendText(text) {
      const clean = (text || '').trim();
      if (!clean) return false;
      if (this.isPausedIdle && this.isSessionActive) {
        // Resume connection first if paused while muted
        this.resumeFromMute();
        return false;
      }
      if (!this.isSetupComplete || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      this.lastActivityAt = Date.now();
      this._sendJson({
        realtimeInput: {
          text: clean,
        },
      });
      return true;
    }

    /**
     * Guard against the 120-second server client inactivity timeout (code 1008).
     * When muted for >85s, gracefully close socket while preserving resumption handle.
     */
    notifyMuteState(isMuted) {
      if (this.idlePauseTimer) {
        clearTimeout(this.idlePauseTimer);
        this.idlePauseTimer = null;
      }
      if (!this.isSessionActive) return;

      if (isMuted) {
        this.sendAudioStreamEnd();
        this.idlePauseTimer = setTimeout(() => {
          if (!this.isSessionActive || !this.ws) return;
          this.isPausedIdle = true;
          this.cb.onNotice('Sambungan dijeda sementara untuk jimat kuota. Nyahsenyap untuk sambung.');
          this.ws.close(1000, 'Idle mute pause');
        }, 85000);
      } else {
        this.resumeFromMute();
      }
    }

    resumeFromMute() {
      if (this.idlePauseTimer) {
        clearTimeout(this.idlePauseTimer);
        this.idlePauseTimer = null;
      }
      if (!this.isSessionActive) return;
      if (this.isPausedIdle || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.isPausedIdle = false;
        this._connect(true);
      }
    }

    _rotateKeyAndReconnect(reason) {
      this.keyIndex = (this.keyIndex + 1) % this.keys.length;
      this.keysTriedThisCycle++;
      // New API key cannot resume a handle created under another project/key
      this.resumptionHandle = null;
      this.didFallbackFresh = true;
      this.cb.onKeyRotated(this.keyIndex, this.keys.length);
      this.cb.onNotice(`Kunci penuh (${reason}). Tukar ke Kunci #${this.keyIndex + 1}...`);
      setTimeout(() => this._connect(true), 450);
    }

    _scheduleReconnect(lastReason) {
      this.reconnectAttempts++;
      if (this.reconnectAttempts > 8) {
        this.cb.onError(`Sambungan terputus beberapa kali: ${lastReason}`);
        this.isSessionActive = false;
        this.cb.onStatus('error');
        return;
      }
      const delay = Math.min(8000, 700 * Math.pow(1.65, this.reconnectAttempts - 1));
      this.cb.onStatus('reconnecting');
      this.cb.onNotice(`Menyambung semula (${this.reconnectAttempts})...`);
      this.reconnectTimer = setTimeout(() => {
        if (this.isSessionActive && !this.intentionalClose) {
          this._connect(true);
        }
      }, delay);
    }

    _formatErrorMalay(code, reason) {
      const r = (reason || '').trim();
      if (isQuotaOrAuthError(r)) {
        if (r.toLowerCase().includes('valid') || r.toLowerCase().includes('invalid')) {
          return 'Kunci API Gemini tidak sah. Sila semak semula di Tetapan.';
        }
        return 'Had kuota API dicapai (429). Tambah kunci API sandaran di Tetapan atau cuba sebentar lagi.';
      }
      if (code === 1008 && r.toLowerCase().includes('inactivity')) {
        return 'Sesi tamat kerana tiada aktiviti selama 2 minit.';
      }
      if (code === 1007) {
        return `Model atau tetapan ditolak (${r || 'kod 1007'}). Cuba pilih Gemini 4 Live.`;
      }
      if (code === 1006) {
        return 'Tiada sambungan internet atau kunci API/model tidak dibenarkan.';
      }
      return r ? `Sambungan terputus: ${r} (kod ${code})` : `Sambungan terputus (kod ${code}).`;
    }

    _sendJson(obj) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(obj));
      }
    }

    _clearTimers() {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      if (this.goAwayTimer) {
        clearTimeout(this.goAwayTimer);
        this.goAwayTimer = null;
      }
      if (this.idlePauseTimer) {
        clearTimeout(this.idlePauseTimer);
        this.idlePauseTimer = null;
      }
      if (this.keepAliveTimer) {
        clearInterval(this.keepAliveTimer);
        this.keepAliveTimer = null;
      }
    }

    stop() {
      this.intentionalClose = true;
      this.isSessionActive = false;
      this.isSetupComplete = false;
      this.isPausedIdle = false;
      this._clearTimers();
      if (this.ws) {
        try {
          this.ws.close(1000, 'Tamat oleh pengguna');
        } catch (_) {}
        this.ws = null;
      }
      this.cb.onStatus('closed');
    }
  }

  global.GeminiLiveClient = GeminiLiveClient;
  global.SuaraUtils = { parseApiKeys, fetchPrebuiltVoices };
})(window);
