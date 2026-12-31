/**
 * Permanent background music engine powered by the YouTube IFrame Player API
 * (music-only, hidden off-screen, looped) with seamless fallback to a gentle
 * synthesized music-box soundscape if embedding is unavailable or blocked.
 * Also supports optional local audio file override and soft transition chimes.
 */
export const PERMANENT_YT_VIDEO_ID = 'AnpxhP6vHaE';
export const PERMANENT_YT_TITLE = 'Snowman — Sia';

interface YTPlayerEvent {
  target: YTPlayer;
  data?: number;
}

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  unMute: () => void;
  mute: () => void;
  setVolume: (volume: number) => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getPlayerState: () => number;
  getIframe?: () => HTMLIFrameElement;
  destroy?: () => void;
}

interface YTApi {
  Player: new (
    element: HTMLElement,
    options: {
      width: string | number;
      height: string | number;
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: YTPlayerEvent) => void;
        onStateChange?: (event: YTPlayerEvent) => void;
        onError?: (event: YTPlayerEvent) => void;
      };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_STATE_ENDED = 0;
const YT_STATE_PLAYING = 1;
const YT_STATE_PAUSED = 2;

class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private customGain: GainNode | null = null;
  private customAudio: HTMLAudioElement | null = null;
  private customSource: MediaElementAudioSourceNode | null = null;
  private customTrackUrl: string | null = null;
  private customTrackName: string | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private loopTimer: number | null = null;
  private noteIndex = 0;
  private enabled = false;
  private userMuted = false;
  private stateListenerAttached = false;

  // Persistent hidden YouTube music-only player state
  private ytPlayer: YTPlayer | null = null;
  private ytHost: HTMLDivElement | null = null;
  private ytReady = false;
  private ytFailed = false;
  private ytApiLoading = false;
  private ytPlaying = false;
  private ytStatusListeners = new Set<(usingFallback: boolean) => void>();

  // Export recording audio synchronization state
  private exporting = false;
  private exportMode: 'custom' | 'score' | null = null;
  private exportNodes: Array<{ stop: (when?: number) => void; disconnect: () => void }> = [];

  // Delicate F#maj9 / D#m7 dreamy midnight arpeggio frequencies (fallback only)
  private readonly sequence = [
    369.99, 440.0, 554.37, 659.25,
    493.88, 554.37, 739.99, 659.25,
    329.63, 415.3, 493.88, 659.25,
    293.66, 369.99, 440.0, 554.37,
  ];

  public subscribeFallbackChange(cb: (usingFallback: boolean) => void): () => void {
    this.ytStatusListeners.add(cb);
    return () => {
      this.ytStatusListeners.delete(cb);
    };
  }

  public isUsingFallbackSynth(): boolean {
    return this.ytFailed && !this.customTrackUrl;
  }

  private notifyFallbackChange(): void {
    const usingFallback = this.isUsingFallbackSynth();
    this.ytStatusListeners.forEach((cb) => cb(usingFallback));
  }

  private isYouTubeActive(): boolean {
    return !this.customTrackUrl && !this.ytFailed;
  }

  private ensureYouTubePlayer(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (this.ytFailed || this.ytPlayer || this.ytApiLoading) return;

    if (!this.ytHost) {
      const host = document.createElement('div');
      host.id = 'yt-bg-audio-host';
      host.setAttribute('aria-hidden', 'true');
      host.style.position = 'fixed';
      host.style.left = '-9999px';
      host.style.bottom = '0';
      host.style.width = '200px';
      host.style.height = '200px';
      host.style.opacity = '0.001';
      host.style.pointerEvents = 'none';
      host.style.overflow = 'hidden';
      host.style.zIndex = '-1';

      const mount = document.createElement('div');
      host.appendChild(mount);
      document.body.appendChild(host);
      this.ytHost = host;
    }

    const createPlayer = () => {
      if (this.ytPlayer || this.ytFailed || !this.ytHost || !window.YT?.Player) return;
      const targetEl = this.ytHost.firstElementChild as HTMLElement | null;
      if (!targetEl) return;

      this.ytPlayer = new window.YT.Player(targetEl, {
        width: 200,
        height: 200,
        videoId: PERMANENT_YT_VIDEO_ID,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          loop: 1,
          modestbranding: 1,
          playlist: PERMANENT_YT_VIDEO_ID,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (event) => {
            this.ytReady = true;
            this.ytFailed = false;
            try {
              const iframe = event.target.getIframe?.();
              if (iframe) {
                iframe.setAttribute('title', `Background music: ${PERMANENT_YT_TITLE}`);
                iframe.setAttribute('tabindex', '-1');
                iframe.setAttribute(
                  'allow',
                  'autoplay; encrypted-media; accelerometer; gyroscope; picture-in-picture',
                );
              }
            } catch {
              // Ignore iframe attribute errors
            }

            try {
              event.target.setVolume(85);
            } catch {
              // Ignore
            }

            if (this.enabled && !this.userMuted && !this.customTrackUrl) {
              this.stopSynthLoop();
              try {
                event.target.unMute();
                event.target.playVideo();
              } catch {
                // Will retry on next user gesture via unlock()
              }
            } else {
              try {
                event.target.pauseVideo();
              } catch {
                // Ignore
              }
            }
          },
          onStateChange: (event) => {
            const state = event.data;
            if (state === YT_STATE_PLAYING) {
              this.ytPlaying = true;
              this.stopSynthLoop();
              if (!this.enabled || this.userMuted || this.customTrackUrl) {
                try {
                  event.target.pauseVideo();
                } catch {
                  // Ignore
                }
              }
            } else if (state === YT_STATE_PAUSED) {
              this.ytPlaying = false;
            } else if (state === YT_STATE_ENDED) {
              this.ytPlaying = false;
              if (this.enabled && !this.userMuted && !this.customTrackUrl) {
                try {
                  event.target.seekTo(0, true);
                  event.target.playVideo();
                } catch {
                  // Ignore
                }
              }
            }
          },
          onError: () => {
            this.ytFailed = true;
            this.ytPlaying = false;
            this.notifyFallbackChange();
            if (this.enabled && !this.userMuted && !this.customTrackUrl) {
              const ctx = this.ensureContext();
              if (ctx && ctx.state === 'running') {
                this.activateAudioEnginePlayback();
              }
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      createPlayer();
      return;
    }

    this.ytApiLoading = true;
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      this.ytApiLoading = false;
      if (typeof prevReady === 'function') {
        prevReady();
      }
      createPlayer();
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        this.ytApiLoading = false;
        this.ytFailed = true;
        this.notifyFallbackChange();
        if (this.enabled && !this.userMuted && !this.customTrackUrl) {
          const ctx = this.ensureContext();
          if (ctx && ctx.state === 'running') {
            this.activateAudioEnginePlayback();
          }
        }
      };
      document.head.appendChild(script);
    }
  }

  private playYouTube(): void {
    this.ensureYouTubePlayer();
    if (!this.ytReady || !this.ytPlayer) return;
    try {
      this.ytPlayer.unMute();
      this.ytPlayer.setVolume(85);
      this.ytPlayer.playVideo();
    } catch {
      // Will retry on next gesture
    }
  }

  private pauseYouTube(): void {
    this.ytPlaying = false;
    if (!this.ytReady || !this.ytPlayer) return;
    try {
      this.ytPlayer.pauseVideo();
    } catch {
      // Ignore
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;
      this.masterGain.connect(this.ctx.destination);
      try {
        this.mediaDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.mediaDest);
      } catch {
        this.mediaDest = null;
      }
    }
    if (!this.stateListenerAttached && this.ctx) {
      this.stateListenerAttached = true;
      this.ctx.addEventListener('statechange', () => {
        if (this.ctx?.state === 'running' && this.enabled && !this.userMuted) {
          if (this.customTrackUrl || this.ytFailed) {
            this.activateAudioEnginePlayback();
          }
        }
      });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private activateAudioEnginePlayback(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.enabled || this.userMuted) return;
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);

    if (this.customTrackUrl) {
      this.pauseYouTube();
      this.stopSynthLoop();
      const el = this.ensureCustomChain(ctx);
      this.masterGain.gain.setTargetAtTime(0.82, now, 0.3);
      if (el) {
        if (el.src !== this.customTrackUrl) {
          el.src = this.customTrackUrl;
        }
        void el.play().catch(() => {});
      }
      return;
    }

    // Never layer synth music box over the active YouTube song
    if (!this.ytFailed) {
      this.stopSynthLoop();
      return;
    }

    this.masterGain.gain.setTargetAtTime(0.34, now, 0.35);
    if (this.loopTimer === null) {
      this.playNextNote();
      this.loopTimer = window.setInterval(() => {
        if (
          this.enabled &&
          !this.userMuted &&
          !this.customTrackUrl &&
          this.ytFailed &&
          this.ctx?.state === 'running'
        ) {
          this.playNextNote();
        }
      }, 980);
    }
  }

  private ensureCustomChain(ctx: AudioContext): HTMLAudioElement | null {
    if (!this.masterGain) return null;
    if (!this.customAudio) {
      const el = new Audio();
      el.loop = true;
      el.preload = 'auto';
      this.customAudio = el;
    }
    if (!this.customSource) {
      try {
        this.customGain = ctx.createGain();
        this.customGain.gain.value = 0.85;
        this.customSource = ctx.createMediaElementSource(this.customAudio);
        this.customSource.connect(this.customGain);
        this.customGain.connect(this.masterGain);
      } catch {
        return this.customAudio;
      }
    }
    return this.customAudio;
  }

  private stopSynthLoop(): void {
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  public getCustomTrackName(): string | null {
    return this.customTrackName;
  }

  public setCustomTrack(file: File): string {
    this.pauseYouTube();
    const ctx = this.ensureContext();
    if (this.customTrackUrl) {
      URL.revokeObjectURL(this.customTrackUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    this.customTrackUrl = nextUrl;
    this.customTrackName = file.name;
    this.stopSynthLoop();
    this.notifyFallbackChange();

    if (ctx) {
      const el = this.ensureCustomChain(ctx);
      if (el) {
        el.src = nextUrl;
        el.currentTime = 0;
        el.load();
      }
    }

    this.start();
    return this.customTrackName;
  }

  public clearCustomTrack(): void {
    if (this.customAudio) {
      this.customAudio.pause();
      this.customAudio.removeAttribute('src');
      this.customAudio.load();
    }
    if (this.customTrackUrl) {
      URL.revokeObjectURL(this.customTrackUrl);
      this.customTrackUrl = null;
    }
    this.customTrackName = null;
    this.notifyFallbackChange();

    if (this.enabled && !this.userMuted) {
      this.start();
    }
  }

  public restartCustomTrack(): void {
    if (this.customAudio && this.customTrackUrl) {
      try {
        this.customAudio.currentTime = 0;
        if (this.enabled) {
          void this.customAudio.play().catch(() => {});
        }
      } catch {
        // Ignore seek errors before metadata is ready
      }
    }
  }

  public getAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.mediaDest ? this.mediaDest.stream : null;
  }

  /**
   * Synchronizes audio precisely to t=0 for video export.
   * - If the user uploaded a local song: pauses YouTube, seeks to 0:00, awaits readiness,
   *   and routes that exact track into the MediaRecorder stream.
   * - Otherwise (default YouTube music): pauses YouTube so live & exported audio match,
   *   and schedules a sample-accurate winter music-box & pad soundtrack locked to every phase.
   */
  public async beginExportAudio(
    timeline: Array<{ phase: string; duration: number }>,
  ): Promise<'custom' | 'score'> {
    this.stopExportNodes();
    this.stopSynthLoop();
    this.pauseYouTube();
    this.exporting = true;
    this.userMuted = false;
    this.enabled = true;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      this.exportMode = 'score';
      return 'score';
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Proceed gracefully even if resume throws
      }
    }

    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(0.9, now);

    if (this.customTrackUrl) {
      this.exportMode = 'custom';
      const el = this.ensureCustomChain(ctx);
      if (el) {
        if (el.src !== this.customTrackUrl) {
          el.src = this.customTrackUrl;
        }
        el.pause();
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            window.clearTimeout(timer);
            resolve();
          };
          const timer = window.setTimeout(finish, 260);
          el.addEventListener('seeked', finish, { once: true });
          try {
            el.currentTime = 0;
          } catch {
            finish();
          }
        });
        try {
          await el.play();
        } catch {
          // Ignore autoplay rejection; fallback stream still remains attached
        }
      }
      return 'custom';
    }

    this.exportMode = 'score';
    this.scheduleExportScore(ctx, timeline, now + 0.04);
    return 'score';
  }

  public endExportAudio(): void {
    this.stopExportNodes();
    this.exporting = false;
    this.exportMode = null;

    if (this.customTrackUrl) {
      return;
    }

    if (!this.userMuted && this.enabled) {
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(this.ytFailed ? 0.34 : 0.0001, now, 0.25);
      }
      if (!this.ytFailed) {
        this.playYouTube();
      } else if (this.ctx?.state === 'running') {
        this.activateAudioEnginePlayback();
      }
    }
  }

  private stopExportNodes(): void {
    for (const node of this.exportNodes) {
      try {
        node.stop();
      } catch {
        // Already stopped
      }
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    }
    this.exportNodes = [];
  }

  private scheduleExportNote(
    ctx: AudioContext,
    freq: number,
    start: number,
    peak: number,
    duration: number,
    kind: 'bell' | 'pad' | 'bass',
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    let harmonic: OscillatorNode | null = null;
    let hGain: GainNode | null = null;
    let filter: BiquadFilterNode | null = null;

    if (kind === 'bell') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      harmonic = ctx.createOscillator();
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, start);
      hGain = ctx.createGain();
      hGain.gain.value = 0.14;

      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(peak, start + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(env);
      harmonic.connect(hGain);
      hGain.connect(env);
      env.connect(this.masterGain);

      osc.start(start);
      harmonic.start(start);
      osc.stop(start + duration + 0.05);
      harmonic.stop(start + duration + 0.05);
      this.exportNodes.push(osc, harmonic);
    } else {
      osc.type = kind === 'bass' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(kind === 'bass' ? 320 : 680, start);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + Math.min(0.65, duration * 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.masterGain);

      osc.start(start);
      osc.stop(start + duration + 0.08);
      this.exportNodes.push(osc);
    }
  }

  private scheduleExportScore(
    ctx: AudioContext,
    timeline: Array<{ phase: string; duration: number }>,
    t0: number,
  ): void {
    const total = timeline.reduce((sum, s) => sum + s.duration, 0);
    // Warm F#maj9 -> D#m7 -> Emaj9 -> Dmaj9 winter progression
    const chords = [
      [184.99, 277.18, 369.99, 440.0, 554.37, 659.25],
      [155.56, 233.08, 311.13, 369.99, 493.88, 554.37],
      [164.81, 246.94, 329.63, 415.3, 493.88, 659.25],
      [146.83, 220.0, 293.66, 369.99, 440.0, 554.37],
    ];

    const beat = 0.72;
    let t = 0;
    let stepIdx = 0;
    while (t < total - 1.4) {
      const chord = chords[Math.floor(stepIdx / 4) % chords.length];
      if (stepIdx % 4 === 0) {
        const padDur = Math.min(4 * beat + 0.9, total - t);
        this.scheduleExportNote(ctx, chord[0], t0 + t, 0.06, padDur, 'bass');
        this.scheduleExportNote(ctx, chord[1], t0 + t, 0.045, padDur, 'pad');
        this.scheduleExportNote(ctx, chord[2], t0 + t, 0.036, padDur, 'pad');
      }
      const melFreq = chord[2 + (stepIdx % 4)];
      const bellDur = Math.min(2.15, total - t);
      this.scheduleExportNote(ctx, melFreq, t0 + t, 0.11, bellDur, 'bell');
      t += beat;
      stepIdx += 1;
    }

    // Phase-locked transition cues synced to exact storyboard timestamps
    let acc = 0;
    for (const seg of timeline) {
      const segStart = t0 + acc;
      if (seg.phase === 'opening') {
        [440, 554.37, 659.25, 880].forEach((f, i) =>
          this.scheduleExportNote(ctx, f, segStart + i * 0.09, 0.15, 2.0, 'bell'),
        );
      } else if (seg.phase === 'swirl') {
        [369.99, 493.88, 659.25, 739.99, 987.77].forEach((f, i) =>
          this.scheduleExportNote(ctx, f, segStart + i * 0.08, 0.16, 2.5, 'bell'),
        );
      } else if (seg.phase === 'morph') {
        [329.63, 440, 554.37, 659.25, 880, 1108.73].forEach((f, i) =>
          this.scheduleExportNote(ctx, f, segStart + i * 0.09, 0.15, 2.8, 'bell'),
        );
      } else if (seg.phase === 'portrait') {
        // Luminous resolving chord held gently through the final moment
        const holdDur = Math.max(2.6, seg.duration - 0.15);
        this.scheduleExportNote(ctx, 184.99, segStart + 0.1, 0.08, holdDur, 'bass');
        this.scheduleExportNote(ctx, 277.18, segStart + 0.1, 0.055, holdDur, 'pad');
        this.scheduleExportNote(ctx, 369.99, segStart + 0.1, 0.05, holdDur, 'pad');
        [554.37, 659.25, 739.99, 1108.73].forEach((f, i) =>
          this.scheduleExportNote(ctx, f, segStart + 0.35 + i * 0.14, 0.13, Math.max(2.2, holdDur - 0.4), 'bell'),
        );
      }
      acc += seg.duration;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isUserMuted(): boolean {
    return this.userMuted;
  }

  public isRunning(): boolean {
    if (!this.enabled || this.userMuted) return false;
    if (this.isYouTubeActive()) {
      return this.ytPlaying;
    }
    return this.ctx?.state === 'running';
  }

  public start(): void {
    this.userMuted = false;
    this.enabled = true;

    if (this.isYouTubeActive()) {
      this.stopSynthLoop();
      this.playYouTube();
      // Keep AudioContext warm for subtle UI chimes
      this.ensureContext();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (ctx.state === 'running') {
      this.activateAudioEnginePlayback();
    } else {
      void ctx
        .resume()
        .then(() => {
          if (this.enabled && !this.userMuted && this.ctx?.state === 'running') {
            this.activateAudioEnginePlayback();
          }
        })
        .catch(() => {});
    }
  }

  public unlock(): boolean {
    if (this.userMuted || !this.enabled) return false;

    if (this.isYouTubeActive()) {
      this.playYouTube();
      this.ensureContext();
      return this.ytPlaying;
    }

    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'running') {
      this.activateAudioEnginePlayback();
      return true;
    }
    void ctx
      .resume()
      .then(() => {
        if (this.enabled && !this.userMuted && this.ctx?.state === 'running') {
          this.activateAudioEnginePlayback();
        }
      })
      .catch(() => {});
    return false;
  }

  public stop(): void {
    this.userMuted = true;
    this.enabled = false;
    this.pauseYouTube();
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.25);
    }
    if (this.customAudio) {
      this.customAudio.pause();
    }
    this.stopSynthLoop();
  }

  public toggle(): boolean {
    if (this.enabled) {
      this.stop();
    } else {
      this.start();
    }
    return this.enabled;
  }

  public playChime(type: 'open' | 'burst' | 'reveal'): void {
    if (!this.enabled || this.userMuted || this.exporting) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (this.isYouTubeActive()) {
      // Ensure gain allows subtle transition chimes over YouTube music
      this.masterGain.gain.setTargetAtTime(0.55, ctx.currentTime, 0.05);
    }

    const chords: Record<'open' | 'burst' | 'reveal', number[]> = {
      open: [440, 554.37, 659.25, 880],
      burst: [369.99, 493.88, 659.25, 987.77],
      reveal: [329.63, 440, 554.37, 659.25, 880],
    };

    const peak = this.customTrackUrl || this.isYouTubeActive() ? 0.045 : 0.22;
    const notes = chords[type];
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.08;
      this.triggerBell(ctx, freq, start, peak, 1.9);
    });
  }

  private playNextNote(): void {
    if (!this.ctx || !this.masterGain) return;
    const freq = this.sequence[this.noteIndex % this.sequence.length];
    this.noteIndex += 1;
    const now = this.ctx.currentTime;
    this.triggerBell(this.ctx, freq, now, 0.14, 2.4);
    if (this.noteIndex % 4 === 1) {
      // Soft octave-lower warmth
      this.triggerPad(this.ctx, freq / 2, now, 0.075, 3.6);
    }
  }

  private triggerBell(
    ctx: AudioContext,
    freq: number,
    start: number,
    peak: number,
    duration: number,
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const env = ctx.createGain();
    const hGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, start);
    hGain.gain.value = 0.16;

    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(peak, start + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(env);
    harmonic.connect(hGain);
    hGain.connect(env);
    env.connect(this.masterGain);

    osc.start(start);
    harmonic.start(start);
    osc.stop(start + duration + 0.05);
    harmonic.stop(start + duration + 0.05);
  }

  private triggerPad(
    ctx: AudioContext,
    freq: number,
    start: number,
    peak: number,
    duration: number,
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(600, start);

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc.start(start);
    osc.stop(start + duration + 0.08);
  }
}

export const ambientAudio = new AmbientSoundEngine();
