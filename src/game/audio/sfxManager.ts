type SfxKey =
  | 'fart'
  | 'flush'
  | 'adjust'
  | 'targetHit'
  | 'targetLoop'
  | 'bombTick'
  | 'ambience'
  | 'airStream';

const SFX_PATHS: Record<SfxKey, string> = {
  fart: '/sfx/fart.mp3',
  flush: '/sfx/flush.mp3',
  adjust: '/sfx/adjust.mp3',
  targetHit: '/sfx/target-hit.mp3',
  targetLoop: '/sfx/target-loop.mp3',
  bombTick: '/sfx/bomb-tick.mp3',
  ambience: '/sfx/gameplay-ambience.mp3',
  airStream: '/sfx/air-stream.mp3',
};

interface ActiveLoop {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

class SfxManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private buffers = new Map<SfxKey, AudioBuffer>();
  private loadingPromise: Promise<void> | null = null;

  private masterVolume = 0.85;
  private sfxVolume = 1;
  private muted = false;

  private adjustLoop: ActiveLoop | null = null;
  private targetLoop: ActiveLoop | null = null;
  private bombTickLoop: ActiveLoop | null = null;
  private ambienceLoop: ActiveLoop | null = null;
  private airStreamLoop: ActiveLoop | null = null;
  private targetDecayTimer: number | null = null;
  private flushSource: AudioBufferSourceNode | null = null;
  private gameplayActive = false;

  private lastTargetHitAt = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);
    }
    return this.ctx;
  }

  public applyAudioSettings(
    masterVolume: number,
    sfxVolume: number,
    muted: boolean
  ): void {
    this.masterVolume = Math.max(0, Math.min(1, masterVolume));
    this.sfxVolume = Math.max(0, Math.min(1, sfxVolume));
    this.muted = muted;

    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        now,
        0.015
      );
    }
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.015);
    }
  }

  /**
   * Unlocks Web Audio on the first user interaction and preloads all SFX buffers.
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume()
        .then(() => {
          if (this.gameplayActive) this.startAmbience();
        })
        .catch(() => { });
    } else if (this.gameplayActive) {
      this.startAmbience();
    }

    if (!this.loadingPromise) {
      this.loadingPromise = this.preloadAll(ctx);
    }
  }

  private async preloadAll(ctx: AudioContext): Promise<void> {
    const entries = Object.entries(SFX_PATHS) as Array<[SfxKey, string]>;
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const response = await fetch(url);
          if (!response.ok) return;
          const arrayBuffer = await response.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arrayBuffer);
          this.buffers.set(key, decoded);
          if (key === 'ambience' && this.gameplayActive) {
            this.startAmbience();
          }
        } catch {
          // Ignore individual audio load errors so gameplay never breaks.
        }
      })
    );
  }

  public setGameplayActive(active: boolean): void {
    this.gameplayActive = active;
    if (active) {
      this.startAmbience();
    } else {
      this.stopAmbience();
      this.stopLoops();
    }
  }

  private startAmbience(): void {
    if (this.ambienceLoop || !this.gameplayActive || !this.ctx || !this.masterGain) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    const buffer = this.buffers.get('ambience');
    if (!buffer) return;

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0.08;
    source.loopEnd = Math.max(0.5, buffer.duration - 0.1);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.8, now + 0.12);

    source.connect(gain);
    gain.connect(this.masterGain);
    source.start(now, 0.08);

    this.ambienceLoop = { source, gain };
  }

  private stopAmbience(): void {
    if (!this.ambienceLoop || !this.ctx) return;
    const { source, gain } = this.ambienceLoop;
    this.ambienceLoop = null;

    const now = this.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
      source.stop(now + 0.13);
    } catch {
      // Source may already be stopped.
    }
  }

  /**
   * Starts smooth adjustment loop while dragging body angle or pressure arrow.
   * No-ops if already playing so pointermove never restarts the sound.
   */
  public startAdjust(): void {
    this.unlock();
    if (this.adjustLoop || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const buffer = this.buffers.get('adjust');
    if (!buffer) return;

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0.04;
    source.loopEnd = Math.max(0.2, buffer.duration - 0.06);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.035);

    source.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    source.start(now, 0.04);

    this.adjustLoop = { source, gain };
  }

  public stopAdjust(): void {
    if (!this.adjustLoop || !this.ctx) return;
    const { source, gain } = this.adjustLoop;
    this.adjustLoop = null;

    const now = this.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.045);
      source.stop(now + 0.055);
    } catch {
      // Source may already be stopped.
    }
  }

  /**
   * Triggers only when a droplet actually enters the target opening.
   * Combines a pitch-varied splash hit (throttled) with a smooth target-stream loop.
   */
  public playTargetEntry(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (nowMs - this.lastTargetHitAt >= 62) {
      this.lastTargetHitAt = nowMs;
      const hitBuffer = this.buffers.get('targetHit');
      if (hitBuffer) {
        const now = this.ctx.currentTime;
        const source = this.ctx.createBufferSource();
        source.buffer = hitBuffer;
        source.playbackRate.value = 0.9 + Math.random() * 0.24;

        const gain = this.ctx.createGain();
        const peak = 0.19 + Math.random() * 0.09;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.01);
        gain.gain.linearRampToValueAtTime(0.0001, now + hitBuffer.duration);

        source.connect(gain);
        gain.connect(this.sfxGain ?? this.masterGain);
        source.start(now);
      }
    }

    this.keepTargetLoopAlive();
  }

  private keepTargetLoopAlive(): void {
    if (!this.ctx || !this.masterGain) return;

    if (this.targetDecayTimer !== null) {
      window.clearTimeout(this.targetDecayTimer);
    }
    this.targetDecayTimer = window.setTimeout(() => {
      this.targetDecayTimer = null;
      this.stopTargetLoop();
    }, 170);

    if (this.targetLoop) return;
    const buffer = this.buffers.get('targetLoop');
    if (!buffer) return;

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0.08;
    source.loopEnd = Math.max(0.4, buffer.duration - 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.045);

    source.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    source.start(now, 0.08);

    this.targetLoop = { source, gain };
  }

  public stopTargetLoop(): void {
    if (this.targetDecayTimer !== null) {
      window.clearTimeout(this.targetDecayTimer);
      this.targetDecayTimer = null;
    }
    if (!this.targetLoop || !this.ctx) return;
    const { source, gain } = this.targetLoop;
    this.targetLoop = null;

    const now = this.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
      source.stop(now + 0.13);
    } catch {
      // Source may already be stopped.
    }
  }

  /**
   * Plays the toilet flush sound synchronized with the level congratulation screen.
   */
  public playFlush(): void {
    this.unlock();
    this.stopLoops();
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const buffer = this.buffers.get('flush');
    if (!buffer) return;

    if (this.flushSource) {
      try {
        this.flushSource.stop();
      } catch {
        // Ignore already-stopped source.
      }
      this.flushSource = null;
    }

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.46, now + 0.02);

    source.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    source.start(now);
    source.onended = () => {
      if (this.flushSource === source) {
        this.flushSource = null;
      }
    };
    this.flushSource = source;
  }

  /**
   * Plays the fart sound when the player fails due to running out of bladder energy.
   */
  public playFart(): void {
    this.unlock();
    this.stopLoops();
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const buffer = this.buffers.get('fart');
    if (!buffer) return;

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.44, now + 0.012);

    source.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    source.start(now);
  }

  /**
   * Starts the bomb ticking loop during the final 3 seconds of bladder energy.
   * No-ops if already ticking.
   */
  public startBombTick(): void {
    this.unlock();
    if (this.bombTickLoop || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const buffer = this.buffers.get('bombTick');
    if (!buffer) return;

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = Math.max(0.5, buffer.duration - 0.015);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.025);

    source.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    source.start(now, 0);

    this.bombTickLoop = { source, gain };
  }

  public stopBombTick(): void {
    if (!this.bombTickLoop || !this.ctx) return;
    const { source, gain } = this.bombTickLoop;
    this.bombTickLoop = null;

    const now = this.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.045);
      source.stop(now + 0.055);
    } catch {
      // Source may already be stopped.
    }
  }

  /**
   * Starts the in-air urine stream loop while droplets are flying before touching anything.
   * No-ops if already playing.
   */
  public startAirStream(): void {
    this.unlock();
    if (this.airStreamLoop || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const buffer = this.buffers.get('airStream');
    if (!buffer) return;

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0.04;
    source.loopEnd = Math.max(0.3, buffer.duration - 0.06);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.34, now + 0.03);

    source.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    source.start(now, 0.04);

    this.airStreamLoop = { source, gain };
  }

  public stopAirStream(): void {
    if (!this.airStreamLoop || !this.ctx) return;
    const { source, gain } = this.airStreamLoop;
    this.airStreamLoop = null;

    const now = this.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.06);
      source.stop(now + 0.07);
    } catch {
      // Source may already be stopped.
    }
  }

  public stopLoops(): void {
    this.stopAdjust();
    this.stopTargetLoop();
    this.stopBombTick();
    this.stopAirStream();
  }

  public stopAll(includeFlush = false): void {
    this.gameplayActive = false;
    this.stopAmbience();
    this.stopLoops();
    if (includeFlush && this.flushSource) {
      try {
        this.flushSource.stop();
      } catch {
        // Ignore already-stopped source.
      }
      this.flushSource = null;
    }
  }
}

export const sfxManager = new SfxManager();
