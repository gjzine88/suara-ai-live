/**
 * SuaraAI Audio Engine — Optimized for iPhone 13 / iOS Safari PWA
 * - Unlocks AudioContext cleanly inside user gesture
 * - Sets navigator.audioSession.type = 'play-and-record' when supported
 * - Captures mic at 16kHz 16-bit LE mono PCM (AudioWorklet + ScriptProcessor fallback)
 * - Plays Gemini 24kHz 16-bit LE mono PCM with smooth jitter-buffered scheduling
 * - Supports instant barge-in audio flush
 * - Exposes live input & output RMS levels for the reactive fluid orb
 * - Manages Screen Wake Lock to prevent iPhone screen sleep during calls
 */

(function (global) {
  'use strict';

  const TARGET_INPUT_RATE = 16000;
  const OUTPUT_SAMPLE_RATE = 24000;

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    let binary = '';
    const step = 0x8000;
    for (let i = 0; i < len; i += step) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + step, len)));
    }
    return btoa(binary);
  }

  function base64ToInt16Array(base64) {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Int16Array(bytes.buffer);
  }

  class AudioEngine {
    constructor(options = {}) {
      this.onPcmChunk = options.onPcmChunk || (() => {});
      this.onInputLevel = options.onInputLevel || (() => {});
      this.onOutputStateChange = options.onOutputStateChange || (() => {});

      this.ctx = null;
      this.mediaStream = null;
      this.micSource = null;
      this.workletNode = null;
      this.scriptNode = null;
      this.silentGain = null;

      this.outputGain = null;
      this.outputAnalyser = null;
      this.outputFreqData = null;

      this.activeSources = new Set();
      this.nextPlayTime = 0;
      this.isPlaying = false;
      this.isMuted = false;
      this.isCapturing = false;
      this.inputRms = 0;
      this.outputRms = 0;
      this.workletLoaded = false;

      // Wake Lock state
      this.wakeLock = null;
      this.wakeLockDesired = false;

      // Fallback downsampler state (for older iOS Safari without AudioWorklet)
      this._fbOffset = 0;
      this._fbSum = 0;
      this._fbCount = 0;
      this._fbOut = new Int16Array(1024);
      this._fbIdx = 0;
      this._fbRmsSum = 0;
      this._fbRmsCount = 0;

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
          if (this.wakeLockDesired && !this.wakeLock) {
            this.requestWakeLock().catch(() => {});
          }
        }
      });
    }

    /**
     * Must be called synchronously inside a user tap handler on iOS Safari.
     */
    async unlock() {
      // Configure iOS audio session routing for clear loudspeaker output during live chat
      try {
        if ('audioSession' in navigator) {
          navigator.audioSession.type = 'play-and-record';
        }
      } catch (_) {
        // Older iOS versions ignore audioSession
      }

      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) {
          throw new Error('Pelayar ini tidak menyokong Web Audio API.');
        }
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });

        this.outputGain = this.ctx.createGain();
        this.outputGain.gain.value = 1.0;

        this.outputAnalyser = this.ctx.createAnalyser();
        this.outputAnalyser.fftSize = 256;
        this.outputAnalyser.smoothingTimeConstant = 0.65;
        this.outputFreqData = new Uint8Array(this.outputAnalyser.frequencyBinCount);

        this.outputGain.connect(this.outputAnalyser);
        this.outputAnalyser.connect(this.ctx.destination);
      }

      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      // Play a tiny silent buffer to reliably unlock iOS Safari audio output
      try {
        const silence = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const src = this.ctx.createBufferSource();
        src.buffer = silence;
        src.connect(this.ctx.destination);
        src.start(0);
      } catch (_) {}
    }

    async startCapture() {
      if (this.isCapturing) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Akses mikrofon memerlukan HTTPS atau localhost di iPhone Safari.');
      }

      await this.unlock();

      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });

      this.micSource = this.ctx.createMediaStreamSource(this.mediaStream);
      this.silentGain = this.ctx.createGain();
      this.silentGain.gain.value = 0;

      // Prefer AudioWorklet; gracefully fall back to ScriptProcessorNode if needed
      let usedWorklet = false;
      if (this.ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          if (!this.workletLoaded) {
            await this.ctx.audioWorklet.addModule('pcm-worklet.js');
            this.workletLoaded = true;
          }
          this.workletNode = new AudioWorkletNode(this.ctx, 'pcm16-downsampler');
          this.workletNode.port.onmessage = (event) => {
            const { pcm, rms } = event.data || {};
            if (!pcm) return;
            this._handleChunk(pcm, rms);
          };
          this.micSource.connect(this.workletNode);
          this.workletNode.connect(this.silentGain);
          this.silentGain.connect(this.ctx.destination);
          usedWorklet = true;
        } catch (err) {
          console.warn('AudioWorklet gagal, guna fallback ScriptProcessor:', err);
          usedWorklet = false;
        }
      }

      if (!usedWorklet) {
        this._setupScriptProcessorFallback();
      }

      this.isCapturing = true;
    }

    _setupScriptProcessorFallback() {
      const bufferSize = 2048;
      const ratio = this.ctx.sampleRate / TARGET_INPUT_RATE;
      this._fbOffset = 0;
      this._fbSum = 0;
      this._fbCount = 0;
      this._fbIdx = 0;
      this._fbRmsSum = 0;
      this._fbRmsCount = 0;

      this.scriptNode = this.ctx.createScriptProcessor(bufferSize, 1, 1);
      this.scriptNode.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        for (let i = 0; i < input.length; i++) {
          const s = input[i];
          this._fbSum += s;
          this._fbCount++;
          this._fbOffset += 1;

          if (this._fbOffset >= ratio) {
            this._fbOffset -= ratio;
            const avg = this._fbCount > 0 ? this._fbSum / this._fbCount : s;
            this._fbSum = 0;
            this._fbCount = 0;

            const clamped = avg > 1 ? 1 : avg < -1 ? -1 : avg;
            this._fbOut[this._fbIdx++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
            this._fbRmsSum += clamped * clamped;
            this._fbRmsCount++;

            if (this._fbIdx >= this._fbOut.length) {
              const rms = Math.sqrt(this._fbRmsSum / Math.max(1, this._fbRmsCount));
              const copy = new Int16Array(this._fbOut);
              this._handleChunk(copy.buffer, rms);
              this._fbIdx = 0;
              this._fbRmsSum = 0;
              this._fbRmsCount = 0;
            }
          }
        }
      };

      this.micSource.connect(this.scriptNode);
      this.scriptNode.connect(this.silentGain);
      this.silentGain.connect(this.ctx.destination);
    }

    _handleChunk(pcmArrayBuffer, rms) {
      if (this.isMuted) {
        this.inputRms = 0;
        this.onInputLevel(0);
        return;
      }
      this.inputRms = Math.min(1, rms * 4.5);
      this.onInputLevel(this.inputRms);
      this.onPcmChunk(arrayBufferToBase64(pcmArrayBuffer));
    }

    setMuted(muted) {
      this.isMuted = Boolean(muted);
      if (this.isMuted) {
        this.inputRms = 0;
        this.onInputLevel(0);
      }
      if (this.mediaStream) {
        for (const track of this.mediaStream.getAudioTracks()) {
          track.enabled = !this.isMuted;
        }
      }
    }

    /**
     * Queue a base64-encoded 24kHz Int16 LE mono PCM chunk for smooth playback.
     */
    queuePcm24k(base64Data) {
      if (!this.ctx || !base64Data) return;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      const int16 = base64ToInt16Array(base64Data);
      if (int16.length === 0) return;

      const float32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) {
        float32[i] = int16[i] / 0x8000;
      }

      const audioBuffer = this.ctx.createBuffer(1, float32.length, OUTPUT_SAMPLE_RATE);
      audioBuffer.copyToChannel(float32, 0);

      const source = this.ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.outputGain);

      const now = this.ctx.currentTime;
      // Add tiny jitter buffer cushion (50ms) when starting from idle
      if (this.nextPlayTime < now + 0.01) {
        this.nextPlayTime = now + 0.05;
      }

      const startAt = this.nextPlayTime;
      this.nextPlayTime = startAt + audioBuffer.duration;

      this.activeSources.add(source);
      if (!this.isPlaying) {
        this.isPlaying = true;
        this.onOutputStateChange(true);
      }

      source.onended = () => {
        this.activeSources.delete(source);
        if (this.activeSources.size === 0 && this.ctx && this.ctx.currentTime >= this.nextPlayTime - 0.05) {
          this.isPlaying = false;
          this.outputRms = 0;
          this.onOutputStateChange(false);
        }
      };

      source.start(startAt);
    }

    /**
     * Immediately stop all queued AI speech (native barge-in).
     */
    flushPlayback() {
      for (const source of this.activeSources) {
        try {
          source.onended = null;
          source.stop(0);
          source.disconnect();
        } catch (_) {}
      }
      this.activeSources.clear();
      this.nextPlayTime = this.ctx ? this.ctx.currentTime : 0;
      if (this.isPlaying) {
        this.isPlaying = false;
        this.outputRms = 0;
        this.onOutputStateChange(false);
      }
    }

    /**
     * Reads current AI output audio amplitude (0..1) for smooth 60fps orb animation.
     */
    getOutputLevel() {
      if (!this.isPlaying || !this.outputAnalyser || !this.outputFreqData) {
        this.outputRms *= 0.85;
        return this.outputRms;
      }
      this.outputAnalyser.getByteTimeDomainData(this.outputFreqData);
      let sum = 0;
      const len = this.outputFreqData.length;
      for (let i = 0; i < len; i++) {
        const v = (this.outputFreqData[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / len);
      this.outputRms = Math.min(1, rms * 3.8);
      return this.outputRms;
    }

    getInputLevel() {
      return this.inputRms;
    }

    async requestWakeLock() {
      this.wakeLockDesired = true;
      if (!('wakeLock' in navigator)) return false;
      try {
        if (this.wakeLock) return true;
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => {
          this.wakeLock = null;
        });
        return true;
      } catch (_) {
        return false;
      }
    }

    async releaseWakeLock() {
      this.wakeLockDesired = false;
      if (this.wakeLock) {
        try {
          await this.wakeLock.release();
        } catch (_) {}
        this.wakeLock = null;
      }
    }

    stopCapture() {
      this.isCapturing = false;
      this.inputRms = 0;
      this.onInputLevel(0);

      if (this.workletNode) {
        try {
          this.workletNode.port.onmessage = null;
          this.workletNode.disconnect();
        } catch (_) {}
        this.workletNode = null;
      }
      if (this.scriptNode) {
        try {
          this.scriptNode.onaudioprocess = null;
          this.scriptNode.disconnect();
        } catch (_) {}
        this.scriptNode = null;
      }
      if (this.micSource) {
        try {
          this.micSource.disconnect();
        } catch (_) {}
        this.micSource = null;
      }
      if (this.silentGain) {
        try {
          this.silentGain.disconnect();
        } catch (_) {}
        this.silentGain = null;
      }
      if (this.mediaStream) {
        for (const track of this.mediaStream.getTracks()) {
          track.stop();
        }
        this.mediaStream = null;
      }
    }

    async shutdown() {
      this.stopCapture();
      this.flushPlayback();
      await this.releaseWakeLock();
      // Keep AudioContext alive for fast restart on iOS, just suspend
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }
  }

  global.AudioEngine = AudioEngine;
})(window);
