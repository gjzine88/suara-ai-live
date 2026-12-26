/**
 * SuaraAI — Fallback AI Chat & Voice Bridge (Zero-Backend)
 * Used automatically when all Gemini Live API keys reach quota/rate limit (429),
 * or when the user manually switches to an alternative provider.
 *
 * Supported OpenAI-compatible providers (direct browser fetch, CORS-friendly):
 * - OpenRouter (openrouter/free router & :free models)
 * - Groq (fast free-tier inference)
 * - DeepSeek (deepseek-flash / deepseek-v4-pro)
 * - Custom / Cloud (any OpenAI-compatible chat/completions endpoint)
 *
 * Voice I/O in fallback mode uses iOS Safari / Web Speech APIs:
 * - SpeechRecognition / webkitSpeechRecognition (ms-MY)
 * - speechSynthesis (prefers Malay ms-MY/ms, falls back to id-ID/default)
 */

(function (global) {
  'use strict';

  const PROVIDERS = {
    openrouter: {
      id: 'openrouter',
      label: 'OpenRouter',
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      defaultModel: 'openrouter/free',
      keyUrl: 'https://openrouter.ai/keys',
      keyHint: 'sk-or-...',
    },
    groq: {
      id: 'groq',
      label: 'Groq',
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      defaultModel: 'openai/gpt-oss-120b',
      keyUrl: 'https://console.groq.com/keys',
      keyHint: 'gsk_...',
    },
    deepseek: {
      id: 'deepseek',
      label: 'DeepSeek',
      endpoint: 'https://api.deepseek.com/chat/completions',
      defaultModel: 'deepseek-flash',
      keyUrl: 'https://platform.deepseek.com/api_keys',
      keyHint: 'sk-...',
    },
    custom: {
      id: 'custom',
      label: 'Cloud / Custom',
      endpoint: '',
      defaultModel: '',
      keyUrl: '',
      keyHint: 'API key...',
    },
  };

  function normalizeChatEndpoint(rawUrl) {
    const clean = String(rawUrl || '').trim().replace(/\/+$/, '');
    if (!clean) return '';
    if (/\/chat\/completions$/i.test(clean)) return clean;
    return `${clean}/chat/completions`;
  }

  function getConfiguredProviders(settings) {
    const preferred = settings.fallbackProvider || 'auto';
    const baseOrder = ['openrouter', 'groq', 'deepseek', 'custom'];
    const orderedIds =
      preferred !== 'auto' && PROVIDERS[preferred]
        ? [preferred, ...baseOrder.filter((id) => id !== preferred)]
        : baseOrder;

    const list = [];
    for (const id of orderedIds) {
      if (id === 'openrouter' && (settings.openrouterKey || '').trim().length >= 8) {
        list.push({
          ...PROVIDERS.openrouter,
          apiKey: settings.openrouterKey.trim(),
          model: (settings.openrouterModel || PROVIDERS.openrouter.defaultModel).trim(),
        });
      } else if (id === 'groq' && (settings.groqKey || '').trim().length >= 8) {
        list.push({
          ...PROVIDERS.groq,
          apiKey: settings.groqKey.trim(),
          model: (settings.groqModel || PROVIDERS.groq.defaultModel).trim(),
        });
      } else if (id === 'deepseek' && (settings.deepseekKey || '').trim().length >= 8) {
        list.push({
          ...PROVIDERS.deepseek,
          apiKey: settings.deepseekKey.trim(),
          model: (settings.deepseekModel || PROVIDERS.deepseek.defaultModel).trim(),
        });
      } else if (id === 'custom') {
        const endpoint = normalizeChatEndpoint(settings.customEndpoint);
        const apiKey = (settings.customApiKey || '').trim();
        const model = (settings.customFallbackModel || '').trim();
        if (endpoint && apiKey.length >= 4 && model) {
          list.push({
            ...PROVIDERS.custom,
            endpoint,
            apiKey,
            model,
          });
        }
      }
    }
    return list;
  }

  function isQuotaOrRetryableStatus(status, message) {
    if (status === 429 || status === 401 || status === 402 || status === 403 || status >= 500) {
      return true;
    }
    const m = String(message || '').toLowerCase();
    return (
      m.includes('quota') ||
      m.includes('rate limit') ||
      m.includes('resource_exhausted') ||
      m.includes('insufficient') ||
      m.includes('limit') ||
      m.includes('overload') ||
      m.includes('invalid api key') ||
      m.includes('unauthorized')
    );
  }

  function cleanTextForSpeech(text) {
    return String(text || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/[*_~#>]+/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function buildHandoffPrompt({ systemPrompt, transcript, reason, providerHint }) {
    const recent = (Array.isArray(transcript) ? transcript : [])
      .filter((t) => t && (t.role === 'user' || t.role === 'ai') && t.text)
      .slice(-16)
      .map((t) => `${t.role === 'user' ? 'Pengguna' : 'AI'}: ${t.text.trim()}`)
      .join('\n');

    const lines = [
      'ARAHAN SAMBUNGAN PERBUALAN (SuaraAI — iPhone 13)',
      '================================================',
      reason ? `Sebab bertukar: ${reason}` : 'Sebab bertukar: Sambung sesi secara manual di platform alternatif.',
      providerHint ? `Cadangan platform: ${providerHint}` : 'Cadangan platform: AI Studio (akaun kedua) / Cloud / DeepSeek / OpenRouter / Groq',
      '',
      'Arahan Sistem (Wajib patuh):',
      (systemPrompt || 'Sentiasa balas dalam Bahasa Melayu yang semula jadi, ringkas, dan mesra.').trim(),
      '',
    ];

    if (recent) {
      lines.push('Ringkasan Perbualan Terakhir:');
      lines.push(recent);
      lines.push('');
      lines.push('Sila teruskan perbualan dari mesej terakhir di atas tanpa mengulang pengenalan.');
    } else {
      lines.push('Belum ada transkrip lagi. Sedia untuk mulakan perbualan baharu dalam Bahasa Melayu.');
    }

    return lines.join('\n');
  }

  class FallbackChatClient {
    constructor(callbacks = {}) {
      this.cb = {
        onStatus: callbacks.onStatus || (() => {}), // 'ready' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'closed' | 'error'
        onProviderChanged: callbacks.onProviderChanged || (() => {}), // (providerObj, index, total)
        onUserText: callbacks.onUserText || (() => {}), // (text)
        onAiText: callbacks.onAiText || (() => {}), // (text)
        onNotice: callbacks.onNotice || (() => {}), // (msg)
        onError: callbacks.onError || (() => {}), // (msg)
        onAllExhausted: callbacks.onAllExhausted || (() => {}), // (reason)
        getHistory: callbacks.getHistory || (() => []), // () => [{role, text}]
      };

      this.providers = [];
      this.providerIndex = 0;
      this.systemPrompt = '';
      this.active = false;
      this.isMuted = false;
      this.isSpeaking = false;
      this.isThinking = false;
      this.isRecognizing = false;
      this.abortController = null;
      this.recognition = null;
      this.keepListening = false;
      this.restartTimer = null;
      this.voicePreference = null;
    }

    isSpeechRecognitionSupported() {
      return !!(global.SpeechRecognition || global.webkitSpeechRecognition);
    }

    isSpeechSynthesisSupported() {
      return 'speechSynthesis' in global && typeof global.SpeechSynthesisUtterance === 'function';
    }

    getCurrentProvider() {
      return this.providers[this.providerIndex] || null;
    }

    getProviderCount() {
      return this.providers.length;
    }

    start(settings) {
      this.providers = getConfiguredProviders(settings);
      if (this.providers.length === 0) {
        return false;
      }

      this.providerIndex = 0;
      this.systemPrompt = (settings.systemPrompt || '').trim();
      this.active = true;
      this.isMuted = false;
      this.isSpeaking = false;
      this.isThinking = false;
      this.keepListening = settings.micMode !== 'ptt';

      const current = this.getCurrentProvider();
      this.cb.onProviderChanged(current, this.providerIndex, this.providers.length);
      this.cb.onStatus(this.keepListening ? 'ready' : 'muted');

      if (this.isSpeechSynthesisSupported()) {
        this._pickVoice();
        if (typeof global.speechSynthesis.onvoiceschanged !== 'undefined') {
          global.speechSynthesis.onvoiceschanged = () => this._pickVoice();
        }
      }

      if (this.keepListening && this.isSpeechRecognitionSupported()) {
        this.startListening();
      } else if (!this.isSpeechRecognitionSupported()) {
        this.cb.onNotice('Input suara pelayar tak disokong — guna butang Taip di bawah.');
      }

      return true;
    }

    _pickVoice() {
      if (!this.isSpeechSynthesisSupported()) return null;
      const voices = global.speechSynthesis.getVoices() || [];
      if (voices.length === 0) return null;

      const byLang = (prefix) =>
        voices.filter((v) => String(v.lang || '').toLowerCase().startsWith(prefix));

      const msVoices = byLang('ms');
      if (msVoices.length > 0) {
        this.voicePreference = msVoices.find((v) => v.localService) || msVoices[0];
        return this.voicePreference;
      }

      const idVoices = byLang('id');
      if (idVoices.length > 0) {
        this.voicePreference = idVoices.find((v) => v.localService) || idVoices[0];
        return this.voicePreference;
      }

      this.voicePreference = voices[0];
      return this.voicePreference;
    }

    startListening() {
      if (!this.active || this.isMuted || this.isSpeaking || this.isThinking) return;
      const SR = global.SpeechRecognition || global.webkitSpeechRecognition;
      if (!SR) return;

      this._stopRecognitionOnly();
      try {
        const rec = new SR();
        rec.lang = 'ms-MY';
        rec.continuous = false;
        rec.interimResults = false;
        rec.maxAlternatives = 1;

        rec.onstart = () => {
          if (this.recognition !== rec) return;
          this.isRecognizing = true;
          if (!this.isSpeaking && !this.isThinking) {
            this.cb.onStatus('listening');
          }
        };

        rec.onresult = (event) => {
          if (this.recognition !== rec) return;
          let transcriptText = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            if (res && res[0] && res[0].transcript) {
              transcriptText += res[0].transcript;
            }
          }
          const clean = transcriptText.trim();
          if (clean) {
            this.sendMessage(clean);
          }
        };

        rec.onerror = (event) => {
          if (this.recognition !== rec) return;
          const err = event?.error || '';
          if (err === 'not-allowed' || err === 'service-not-allowed') {
            this.keepListening = false;
            this.cb.onNotice('Pengecaman suara Safari tidak dibenarkan. Guna butang Taip.');
          }
        };

        rec.onend = () => {
          if (this.recognition !== rec) return;
          this.isRecognizing = false;
          this.recognition = null;
          if (this.active && this.keepListening && !this.isMuted && !this.isSpeaking && !this.isThinking) {
            this._scheduleRestartListening(420);
          }
        };

        this.recognition = rec;
        rec.start();
      } catch (_) {
        this.isRecognizing = false;
        this.recognition = null;
      }
    }

    _scheduleRestartListening(delayMs) {
      if (this.restartTimer) clearTimeout(this.restartTimer);
      this.restartTimer = setTimeout(() => {
        if (this.active && this.keepListening && !this.isMuted && !this.isSpeaking && !this.isThinking) {
          this.startListening();
        }
      }, delayMs);
    }

    _stopRecognitionOnly() {
      if (this.restartTimer) {
        clearTimeout(this.restartTimer);
        this.restartTimer = null;
      }
      if (this.recognition) {
        const rec = this.recognition;
        this.recognition = null;
        this.isRecognizing = false;
        try {
          rec.onend = null;
          rec.onerror = null;
          rec.onresult = null;
          rec.abort();
        } catch (_) {}
      }
    }

    setMuted(muted) {
      this.isMuted = !!muted;
      if (this.isMuted) {
        this._stopRecognitionOnly();
        if (!this.isSpeaking && !this.isThinking) {
          this.cb.onStatus('muted');
        }
      } else if (this.active && this.keepListening) {
        this.startListening();
      } else if (this.active && !this.isSpeaking && !this.isThinking) {
        this.cb.onStatus('listening');
      }
    }

    startPttHold() {
      if (!this.active) return;
      this.stopSpeaking();
      this.isMuted = false;
      if (this.isSpeechRecognitionSupported()) {
        this.startListening();
      } else {
        this.cb.onNotice('Guna butang Taip untuk hantar mesej pada peranti ini.');
      }
    }

    endPttHold() {
      if (!this.active) return;
      if (this.recognition) {
        try {
          this.recognition.stop();
        } catch (_) {}
      }
      this.isMuted = true;
      if (!this.isThinking && !this.isSpeaking) {
        this.cb.onStatus('muted');
      }
    }

    stopSpeaking() {
      this.isSpeaking = false;
      if (this.isSpeechSynthesisSupported()) {
        try {
          global.speechSynthesis.cancel();
        } catch (_) {}
      }
    }

    interrupt() {
      this.stopSpeaking();
      if (this.active && !this.isMuted && this.keepListening) {
        this.startListening();
      } else if (this.active && !this.isMuted) {
        this.cb.onStatus('listening');
      }
    }

    async sendMessage(userText) {
      const clean = String(userText || '').trim();
      if (!clean || !this.active) return false;

      this._stopRecognitionOnly();
      this.stopSpeaking();
      if (this.abortController) {
        try {
          this.abortController.abort();
        } catch (_) {}
      }

      this.cb.onUserText(clean);
      this.isThinking = true;
      this.cb.onStatus('thinking');

      const history = this.cb.getHistory()
        .filter((t) => t && (t.role === 'user' || t.role === 'ai') && t.text)
        .slice(-14)
        .map((t) => ({
          role: t.role === 'user' ? 'user' : 'assistant',
          content: t.text,
        }));

      // Ensure the latest user message is included at the end
      const last = history[history.length - 1];
      if (!last || last.role !== 'user' || last.content.trim() !== clean) {
        history.push({ role: 'user', content: clean });
      }

      const messages = [];
      if (this.systemPrompt) {
        messages.push({ role: 'system', content: this.systemPrompt });
      }
      messages.push(...history);

      let tried = 0;
      let lastError = '';

      while (tried < this.providers.length && this.active) {
        const provider = this.providers[this.providerIndex];
        tried++;

        try {
          const reply = await this._callOpenAiCompatible(provider, messages);
          if (!this.active) return false;

          this.isThinking = false;
          const finalReply = (reply || '').trim();
          if (!finalReply) {
            throw new Error(`Tiada jawapan diterima daripada ${provider.label}.`);
          }

          this.cb.onAiText(finalReply);
          this._speak(finalReply);
          return true;
        } catch (err) {
          if (err && err.name === 'AbortError') {
            this.isThinking = false;
            return false;
          }
          const status = err?.httpStatus || 0;
          const msg = err?.message || `Ralat sambungan ${provider.label}.`;
          lastError = `${provider.label}: ${msg}`;

          if (tried < this.providers.length && (isQuotaOrRetryableStatus(status, msg) || status === 0)) {
            this.providerIndex = (this.providerIndex + 1) % this.providers.length;
            const next = this.providers[this.providerIndex];
            this.cb.onProviderChanged(next, this.providerIndex, this.providers.length);
            this.cb.onNotice(`${provider.label} gagal/penuh. Tukar ke ${next.label}...`);
            continue;
          }

          if (tried >= this.providers.length) {
            break;
          }
        }
      }

      this.isThinking = false;
      if (this.active) {
        const errMsg = `Semua alternatif API gagal atau mencapai had (${lastError}).`;
        this.cb.onError(errMsg);
        this.cb.onAllExhausted(errMsg);
        this.cb.onStatus('error');
      }
      return false;
    }

    async _callOpenAiCompatible(provider, messages) {
      this.abortController = new AbortController();
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
      };
      if (provider.id === 'openrouter') {
        headers['HTTP-Referer'] = global.location?.origin || 'https://suara-ai.local';
        headers['X-Title'] = 'SuaraAI Live Voice';
      }

      const body = {
        model: provider.model,
        messages,
        temperature: 0.7,
        max_tokens: 450,
      };

      const res = await fetch(provider.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: this.abortController.signal,
      });

      if (!res.ok) {
        let errDetail = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson?.error?.message) errDetail = errJson.error.message;
        } catch (_) {}
        const error = new Error(errDetail);
        error.httpStatus = res.status;
        throw error;
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (Array.isArray(content)) {
        return content.map((part) => part?.text || '').join(' ');
      }
      return String(content || '');
    }

    _speak(text) {
      const speakable = cleanTextForSpeech(text);
      if (!speakable || !this.isSpeechSynthesisSupported()) {
        if (this.active && !this.isMuted && this.keepListening) {
          this.startListening();
        } else if (this.active) {
          this.cb.onStatus(this.isMuted ? 'muted' : 'listening');
        }
        return;
      }

      try {
        global.speechSynthesis.cancel();
        const utter = new global.SpeechSynthesisUtterance(speakable);
        const voice = this.voicePreference || this._pickVoice();
        if (voice) {
          utter.voice = voice;
          utter.lang = voice.lang || 'ms-MY';
        } else {
          utter.lang = 'ms-MY';
        }
        utter.rate = 1.02;
        utter.pitch = 1.0;

        utter.onstart = () => {
          if (!this.active) return;
          this.isSpeaking = true;
          this.cb.onStatus('speaking');
        };

        utter.onend = () => {
          this.isSpeaking = false;
          if (!this.active) return;
          if (!this.isMuted && this.keepListening) {
            this._scheduleRestartListening(260);
          } else {
            this.cb.onStatus(this.isMuted ? 'muted' : 'listening');
          }
        };

        utter.onerror = () => {
          this.isSpeaking = false;
          if (!this.active) return;
          if (!this.isMuted && this.keepListening) {
            this._scheduleRestartListening(320);
          } else {
            this.cb.onStatus(this.isMuted ? 'muted' : 'listening');
          }
        };

        global.speechSynthesis.speak(utter);
      } catch (_) {
        this.isSpeaking = false;
        this.cb.onStatus(this.isMuted ? 'muted' : 'listening');
      }
    }

    stop() {
      this.active = false;
      this.keepListening = false;
      this.isThinking = false;
      this._stopRecognitionOnly();
      this.stopSpeaking();
      if (this.abortController) {
        try {
          this.abortController.abort();
        } catch (_) {}
        this.abortController = null;
      }
      this.cb.onStatus('closed');
    }
  }

  global.FallbackChatClient = FallbackChatClient;
  global.SuaraFallback = {
    PROVIDERS,
    getConfiguredProviders,
    buildHandoffPrompt,
    normalizeChatEndpoint,
  };
})(window);
