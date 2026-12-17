// Game audio sample playback (Counter-Strike M249 shot/reload + Xonotic dryfire) + Web Audio tab groove.

const SAMPLE_URLS = {
  shot: '/sounds/shot.wav',
  empty: '/sounds/empty-click.wav',
  boxout: '/sounds/m249_boxout.wav',
  boxin: '/sounds/m249_boxin.wav',
  coverdown: '/sounds/m249_coverdown.wav',
  pump: '/sounds/m249_pump.wav',
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.tabMasterGain = null;
    this.isPlayingMusic = false;
    this.musicTimer = null;
    this.stepIndex = 0;
    this.volume = 100;

    this.rawBuffers = {};
    this.decodedBuffers = {};
    this.loadingPromises = {};
    this.preloadRawSamples();
  }

  preloadRawSamples() {
    for (const [key, url] of Object.entries(SAMPLE_URLS)) {
      this.fetchSampleBytes(key, url);
    }
  }

  fetchSampleBytes(key, url) {
    if (typeof window === 'undefined' || this.loadingPromises[key]) {
      return this.loadingPromises[key];
    }
    this.loadingPromises[key] = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        this.rawBuffers[key] = buf;
        if (this.ctx) {
          return this.decodeSample(key);
        }
        return null;
      })
      .catch(() => null);
    return this.loadingPromises[key];
  }

  async decodeSample(key) {
    if (!this.ctx || this.decodedBuffers[key]) {
      return this.decodedBuffers[key] || null;
    }
    const raw = this.rawBuffers[key];
    if (!raw) return null;
    try {
      const audioBuf = await this.ctx.decodeAudioData(raw.slice(0));
      this.decodedBuffers[key] = audioBuf;
      return audioBuf;
    } catch {
      return null;
    }
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.tabMasterGain = this.ctx.createGain();
      this.tabMasterGain.gain.value = this.volume / 100;
      this.tabMasterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);

      for (const key of Object.keys(SAMPLE_URLS)) {
        this.decodeSample(key);
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  createNoiseBuffer(ctx) {
    const length = ctx.sampleRate * 0.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  setVolume(volume) {
    this.volume = Math.max(0, Math.min(100, volume));
    if (this.ctx && this.tabMasterGain) {
      this.tabMasterGain.gain.setTargetAtTime(
        this.volume / 100,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  playBuffer(audioBuf, gainLevel, rateMin = 0.97, rateMax = 1.03, offsetSec = 0) {
    if (!this.ctx || !audioBuf) return;
    const source = this.ctx.createBufferSource();
    source.buffer = audioBuf;
    source.playbackRate.value = rateMin + Math.random() * (rateMax - rateMin);

    const gain = this.ctx.createGain();
    gain.gain.value = gainLevel;

    source.connect(gain);
    gain.connect(this.ctx.destination);
    source.start(this.ctx.currentTime + offsetSec);
  }

  playSampleOrFallback(key, gainLevel, rateMin, rateMax, offsetSec, fallbackFn) {
    const ctx = this.ensureContext();
    if (this.decodedBuffers[key]) {
      this.playBuffer(this.decodedBuffers[key], gainLevel, rateMin, rateMax, offsetSec);
      return;
    }
    this.fetchSampleBytes(key, SAMPLE_URLS[key])
      .then(() => this.decodeSample(key))
      .then((buf) => {
        if (buf) {
          this.playBuffer(buf, gainLevel, rateMin, rateMax, offsetSec);
        } else if (fallbackFn) {
          fallbackFn(ctx);
        }
      });
  }

  playShot(currentVolume) {
    const level = 0.22 + 0.42 * (Math.max(0, currentVolume) / 100);
    this.playSampleOrFallback('shot', level, 0.97, 1.03, 0, (ctx) =>
      this.playSynthShotFallback(ctx, level)
    );
  }

  playDryFire() {
    this.playSampleOrFallback('empty', 0.65, 0.98, 1.02, 0, (ctx) =>
      this.playSynthDryFireFallback(ctx)
    );
  }

  playReload() {
    const ctx = this.ensureContext();
    const stages = [
      { key: 'boxout', offset: 0, gain: 0.65 },
      { key: 'boxin', offset: 0.21, gain: 0.7 },
      { key: 'coverdown', offset: 0.47, gain: 0.65 },
      { key: 'pump', offset: 0.58, gain: 0.72 },
    ];

    const allDecoded = stages.every((s) => Boolean(this.decodedBuffers[s.key]));
    if (allDecoded) {
      for (const s of stages) {
        this.playBuffer(this.decodedBuffers[s.key], s.gain, 0.99, 1.01, s.offset);
      }
      return;
    }

    // Fallback metallic clicks while samples finish decoding
    const now = ctx.currentTime;
    this.playMetallicClick(ctx, now, 340, 140, 0.055, 0.2);
    this.playMetallicClick(ctx, now + 0.26, 260, 95, 0.07, 0.28);
    this.playMetallicClick(ctx, now + 0.47, 680, 290, 0.05, 0.2);
    this.playMetallicClick(ctx, now + 0.62, 980, 480, 0.055, 0.23);
  }

  playSynthShotFallback(ctx, level) {
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(1400, now);
    bandpass.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level * 0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    noise.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.095);
  }

  playSynthDryFireFallback(ctx) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.025);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  playMetallicClick(ctx, startTime, freqStart, freqEnd, duration, peakGain) {
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freqStart, startTime);
    filter.frequency.exponentialRampToValueAtTime(freqEnd, startTime + duration);
    filter.Q.value = 3.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(startTime);
    noise.stop(startTime + duration + 0.01);
  }

  toggleTestAudio() {
    if (this.isPlayingMusic) {
      this.stopTestAudio();
      return false;
    }
    this.startTestAudio();
    return true;
  }

  startTestAudio() {
    this.ensureContext();
    if (this.isPlayingMusic) return;
    this.isPlayingMusic = true;
    this.stepIndex = 0;

    // Chill 112 BPM synth groove routed through tabMasterGain
    const bassPattern = [110, 0, 110, 130.81, 146.83, 0, 130.81, 98];
    const leadPattern = [329.63, 392.0, 440.0, 392.0, 523.25, 440.0, 392.0, 329.63];

    const playStep = () => {
      if (!this.isPlayingMusic || !this.ctx) return;
      const now = this.ctx.currentTime;
      const step = this.stepIndex % 8;

      const bassFreq = bassPattern[step];
      if (bassFreq > 0) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(bassFreq, now);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(480, now);
        filter.frequency.exponentialRampToValueAtTime(180, now + 0.18);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.24, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.tabMasterGain);
        osc.start(now);
        osc.stop(now + 0.23);
      }

      if (step % 2 === 0) {
        const leadFreq = leadPattern[step];
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(leadFreq, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

        osc.connect(gain);
        gain.connect(this.tabMasterGain);
        osc.start(now);
        osc.stop(now + 0.27);
      }

      // Soft hi-hat tick
      const hat = this.ctx.createBufferSource();
      hat.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const hatGain = this.ctx.createGain();
      hatGain.gain.setValueAtTime(step % 2 === 1 ? 0.08 : 0.04, now);
      hatGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      hat.connect(hp);
      hp.connect(hatGain);
      hatGain.connect(this.tabMasterGain);
      hat.start(now);
      hat.stop(now + 0.05);

      this.stepIndex += 1;
    };

    playStep();
    this.musicTimer = window.setInterval(playStep, 260);
  }

  stopTestAudio() {
    this.isPlayingMusic = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
