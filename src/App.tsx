import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  ImagePlus,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CodeText } from './components/CodeText';
import { PersonalizeDrawer } from './components/PersonalizeDrawer';
import { ambientAudio } from './lib/ambientAudio';
import { getCodeSpinnerGlyph } from './lib/codeText';
import {
  drawCompositeFrame,
  EXPORT_HEIGHT,
  EXPORT_WIDTH,
  pickSupportedMimeType,
  STORY_TIMELINE,
  TOTAL_EXPORT_DURATION,
  triggerDownload,
  type ExportProgress,
  type ExportResult,
} from './lib/exportVideo';
import { createNewYearScene, type SceneController } from './three/createScene';
import type { LetterConfig, ScenePhase } from './types/letter';
import { loadLetterConfig, saveLetterConfig } from './types/letter';

export default function App() {
  const [config, setConfig] = useState<LetterConfig>(() => loadLetterConfig());
  const [phase, setPhase] = useState<ScenePhase>('intro');
  const [soundOn, setSoundOn] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showSubtitle, setShowSubtitle] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [spinnerFrame, setSpinnerFrame] = useState('|');
  const [letterExiting, setLetterExiting] = useState(false);
  const [customSongName, setCustomSongName] = useState<string | null>(null);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<SceneController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const configRef = useRef<LetterConfig>(config);
  const exitTimerRef = useRef<number | null>(null);

  // Video export runtime refs (never trigger React re-renders per frame)
  const exportingRef = useRef(false);
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const exportStartMsRef = useRef(0);
  const exportLastUiMsRef = useRef(0);
  const exportActivePhaseRef = useRef<ScenePhase>('intro');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const exportCancelledRef = useRef(false);
  const exportStoppingRef = useRef(false);
  const exportFlushTimerRef = useRef<number | null>(null);
  const [exportAudioMode, setExportAudioMode] = useState<'custom' | 'score' | null>(null);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const stopExportCleanup = useCallback(() => {
    exportingRef.current = false;
    exportStoppingRef.current = false;
    if (exportFlushTimerRef.current !== null) {
      window.clearTimeout(exportFlushTimerRef.current);
      exportFlushTimerRef.current = null;
    }
    ambientAudio.endExportAudio();
    setExportProgress(null);
    setExportAudioMode(null);
    recorderRef.current = null;
  }, []);

  const handleCancelExport = useCallback(() => {
    exportCancelledRef.current = true;
    exportStoppingRef.current = true;
    exportingRef.current = false;
    if (exportFlushTimerRef.current !== null) {
      window.clearTimeout(exportFlushTimerRef.current);
      exportFlushTimerRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      stopExportCleanup();
    }
  }, [stopExportCleanup]);

  const handleOpenEnvelope = useCallback(() => {
    if (!ambientAudio.isUserMuted()) {
      ambientAudio.start();
      setSoundOn(true);
    }
    ambientAudio.playChime('open');
    setPhase('opening');
  }, []);

  const handleSwirlComplete = useCallback(() => {
    if (!exportingRef.current) {
      setPhase('galaxy');
    }
  }, []);

  const handleTriggerMorph = useCallback(() => {
    ambientAudio.playChime('reveal');
    setPhase('morph');
  }, []);

  const handleMorphComplete = useCallback(() => {
    if (!exportingRef.current) {
      setPhase('portrait');
    }
  }, []);

  const resolveStoryboard = useCallback((totalElapsed: number) => {
    let acc = 0;
    for (const step of STORY_TIMELINE) {
      if (totalElapsed < acc + step.duration) {
        return { step, stepElapsed: Math.max(0, totalElapsed - acc) };
      }
      acc += step.duration;
    }
    const last = STORY_TIMELINE[STORY_TIMELINE.length - 1];
    return { step: last, stepElapsed: last.duration };
  }, []);

  const handleBeforeFrame = useCallback(() => {
    if (!exportingRef.current || exportStoppingRef.current) return;
    const totalElapsed = (performance.now() - exportStartMsRef.current) / 1000;
    const { step } = resolveStoryboard(totalElapsed);
    if (step.phase !== exportActivePhaseRef.current) {
      exportActivePhaseRef.current = step.phase;
      sceneRef.current?.setPhase(step.phase);
      setPhase(step.phase);
    }
  }, [resolveStoryboard]);

  const handleRenderFrame = useCallback(
    (webglCanvas: HTMLCanvasElement, currentPhase: ScenePhase, phaseElapsed: number) => {
      if (!exportingRef.current || exportStoppingRef.current || !exportCtxRef.current) return;
      const now = performance.now();
      const totalElapsed = (now - exportStartMsRef.current) / 1000;
      const { step, stepElapsed } = resolveStoryboard(totalElapsed);

      if (step.phase !== exportActivePhaseRef.current) {
        exportActivePhaseRef.current = step.phase;
        sceneRef.current?.setPhase(step.phase);
        setPhase(step.phase);
      }

      const drawPhase = step.phase === currentPhase ? currentPhase : step.phase;
      const drawElapsed =
        step.phase === currentPhase ? Math.max(phaseElapsed, stepElapsed) : stepElapsed;

      drawCompositeFrame(
        exportCtxRef.current,
        webglCanvas,
        drawPhase,
        drawElapsed,
        Math.min(totalElapsed, TOTAL_EXPORT_DURATION),
        configRef.current,
      );

      // Update UI progress bar smoothly (~12Hz) without overhead
      if (now - exportLastUiMsRef.current > 80) {
        exportLastUiMsRef.current = now;
        const pct = Math.min(99, Math.round((totalElapsed / TOTAL_EXPORT_DURATION) * 100));
        setExportProgress({ percent: pct, label: step.label });
      }

      if (totalElapsed >= TOTAL_EXPORT_DURATION) {
        exportingRef.current = false;
        exportStoppingRef.current = true;
        setExportProgress({ percent: 100, label: 'Finishing video' });

        // Guarantee one pristine final frame drawn at the exact end of the story
        const lastStep = STORY_TIMELINE[STORY_TIMELINE.length - 1];
        drawCompositeFrame(
          exportCtxRef.current,
          webglCanvas,
          lastStep.phase,
          lastStep.duration,
          TOTAL_EXPORT_DURATION,
          configRef.current,
        );

        const rec = recorderRef.current;
        if (rec && rec.state !== 'inactive') {
          try {
            rec.requestData();
          } catch {
            // Ignore if browser rejects requestData before flush
          }
          // Give captureStream & encoder time to encode final frame + audio tail
          exportFlushTimerRef.current = window.setTimeout(() => {
            exportFlushTimerRef.current = null;
            if (rec.state !== 'inactive') {
              rec.stop();
            }
          }, 260);
        } else {
          stopExportCleanup();
        }
      }
    },
    [resolveStoryboard, stopExportCleanup],
  );

  const callbacksRef = useRef({
    onOpenEnvelope: handleOpenEnvelope,
    onSwirlComplete: handleSwirlComplete,
    onMorphComplete: handleMorphComplete,
    onTriggerMorph: handleTriggerMorph,
    onBeforeFrame: handleBeforeFrame,
    onFrame: handleRenderFrame,
  });

  useEffect(() => {
    callbacksRef.current = {
      onOpenEnvelope: handleOpenEnvelope,
      onSwirlComplete: handleSwirlComplete,
      onMorphComplete: handleMorphComplete,
      onTriggerMorph: handleTriggerMorph,
      onBeforeFrame: handleBeforeFrame,
      onFrame: handleRenderFrame,
    };
  }, [
    handleOpenEnvelope,
    handleMorphComplete,
    handleSwirlComplete,
    handleTriggerMorph,
    handleBeforeFrame,
    handleRenderFrame,
  ]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const controller = createNewYearScene(mount, config, {
      onOpenEnvelope: () => callbacksRef.current.onOpenEnvelope(),
      onSwirlComplete: () => callbacksRef.current.onSwirlComplete(),
      onMorphComplete: () => callbacksRef.current.onMorphComplete(),
      onTriggerMorph: () => callbacksRef.current.onTriggerMorph(),
      onBeforeFrame: () => callbacksRef.current.onBeforeFrame(),
      onFrame: (canvas, ph, elapsed) => callbacksRef.current.onFrame(canvas, ph, elapsed),
    });
    sceneRef.current = controller;

    return () => {
      controller.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setPhase(phase);
  }, [phase]);

  useEffect(() => {
    sceneRef.current?.updateConfig(config);
  }, [config]);

  // Start ambient music immediately on load; if a browser suspends autoplay
  // until a gesture, unlock automatically on the very first touch/click/key
  // anywhere on the page (never requiring the user to press the mute button).
  useEffect(() => {
    ambientAudio.start();

    const cleanup = () => {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('touchstart', onFirstGesture, true);
      window.removeEventListener('click', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    };

    const onFirstGesture = (e: Event) => {
      if (ambientAudio.isUserMuted()) {
        cleanup();
        return;
      }
      const target = e.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest('[data-sound-toggle]')) {
        return;
      }
      if (ambientAudio.unlock()) {
        setSoundOn(true);
        cleanup();
      }
    };

    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('touchstart', onFirstGesture, true);
    window.addEventListener('click', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);

    return cleanup;
  }, []);

  useEffect(() => {
    if (exportingRef.current) return;
    if (phase === 'intro') {
      setShowSubtitle(false);
      const t = window.setTimeout(() => {
        if (!exportingRef.current) setPhase('envelope');
      }, 4600);
      return () => window.clearTimeout(t);
    }
    if (phase === 'opening') {
      const t = window.setTimeout(() => {
        if (!exportingRef.current) setPhase('letter');
      }, 2200);
      return () => window.clearTimeout(t);
    }
    if (phase === 'portrait') {
      const t = window.setTimeout(() => setShowSubtitle(true), 1600);
      return () => window.clearTimeout(t);
    }
    setShowSubtitle(false);
  }, [phase]);

  // Animate ASCII spinner glyph while unlocking seal or weaving the letter galaxy
  useEffect(() => {
    if (phase !== 'opening' && phase !== 'swirl') return;
    const start = performance.now();
    const id = window.setInterval(() => {
      setSpinnerFrame(getCodeSpinnerGlyph((performance.now() - start) / 1000));
    }, 100);
    return () => window.clearInterval(id);
  }, [phase]);

  // Clear pending letter-dissolve & export-flush timeouts on unmount
  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      if (exportFlushTimerRef.current !== null) {
        window.clearTimeout(exportFlushTimerRef.current);
      }
      ambientAudio.endExportAudio();
    };
  }, []);

  // Revoke previous object URL on unmount or replace
  useEffect(() => {
    return () => {
      if (exportResult?.url) {
        URL.revokeObjectURL(exportResult.url);
      }
    };
  }, [exportResult]);

  const handleStartExport = useCallback(async () => {
    if (exportingRef.current || exportStoppingRef.current) return;
    if (typeof MediaRecorder === 'undefined') {
      setExportError('Video export is not supported in this browser.');
      return;
    }

    setExportError(null);
    if (exportResult?.url) {
      URL.revokeObjectURL(exportResult.url);
      setExportResult(null);
    }

    // Wait briefly for web fonts so canvas text renders crisp from frame 1
    try {
      await Promise.race([
        document.fonts?.ready ?? Promise.resolve(),
        new Promise((r) => window.setTimeout(r, 400)),
      ]);
    } catch {
      // Continue safely
    }

    // Create dedicated 720x1280 vertical HD offscreen compositor
    if (!exportCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = EXPORT_WIDTH;
      c.height = EXPORT_HEIGHT;
      exportCanvasRef.current = c;
      exportCtxRef.current = c.getContext('2d');
    }

    const canvas = exportCanvasRef.current;
    const capture = canvas.captureStream?.(30);
    if (!capture) {
      setExportError('Unable to initialize canvas video capture.');
      return;
    }

    // Synchronize audio cleanly to t=0 (pauses YouTube so heard & exported audio match)
    const audioMode = await ambientAudio.beginExportAudio(STORY_TIMELINE);
    setExportAudioMode(audioMode);
    setSoundOn(true);
    const audioStream = ambientAudio.getAudioStream();
    if (audioStream) {
      audioStream.getAudioTracks().forEach((track) => capture.addTrack(track));
    }

    const { mimeType, ext } = pickSupportedMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(capture, {
            mimeType,
            videoBitsPerSecond: 4_500_000,
            audioBitsPerSecond: 128_000,
          })
        : new MediaRecorder(capture, {
            videoBitsPerSecond: 4_500_000,
            audioBitsPerSecond: 128_000,
          });
    } catch {
      ambientAudio.endExportAudio();
      setExportError('Unable to start video recorder in this browser.');
      return;
    }

    recordedChunksRef.current = [];
    exportCancelledRef.current = false;
    exportStoppingRef.current = false;
    recorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      capture.getTracks().forEach((t) => {
        if (t.kind === 'video') t.stop();
      });

      const wasCancelled = exportCancelledRef.current;
      const chunks = recordedChunksRef.current;
      stopExportCleanup();

      if (wasCancelled || chunks.length === 0) return;

      const finalType = recorder.mimeType || mimeType || 'video/webm';
      const finalExt = finalType.toLowerCase().includes('mp4') ? 'mp4' : ext;
      const blob = new Blob(chunks, { type: finalType });
      const url = URL.createObjectURL(blob);
      const safeName =
        (configRef.current.recipientName || 'Mi-Nina')
          .replace(/[^a-z0-9]+/gi, '-')
          .replace(/^-|-$/g, '') || 'Mi-Nina';
      const filename = `${safeName}-New-Year-2027.${finalExt}`;

      setExportResult({ url, filename, mimeType: finalType });
      triggerDownload(url, filename);
    };

    // Reset story to exact beginning and begin recording locked to audio t=0
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    setLetterExiting(false);
    setDrawerOpen(false);
    exportActivePhaseRef.current = 'intro';
    exportStartMsRef.current = performance.now();
    exportLastUiMsRef.current = 0;
    exportingRef.current = true;
    setExportProgress({ percent: 0, label: STORY_TIMELINE[0].label });
    setPhase('intro');
    sceneRef.current?.setPhase('intro');

    // Larger timeslice produces cleaner MP4 container headers & duration metadata
    recorder.start(1000);
  }, [exportResult, stopExportCleanup]);

  const handleSaveConfig = useCallback((next: LetterConfig) => {
    setConfig(next);
    saveLetterConfig(next);
  }, []);

  const handleOpenGift = useCallback(() => {
    if (exitTimerRef.current !== null || letterExiting) return;
    setLetterExiting(true);
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      setLetterExiting(false);
      ambientAudio.playChime('burst');
      setPhase('swirl');
    }, 650);
  }, [letterExiting]);

  const handleReplay = useCallback(() => {
    if (exportingRef.current) return;
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    setLetterExiting(false);
    setPhase('intro');
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundOn(ambientAudio.toggle());
  }, []);

  const handleOpenPhotoPicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleOpenAudioPicker = useCallback(() => {
    audioInputRef.current?.click();
  }, []);

  const handleAudioChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const name = ambientAudio.setCustomTrack(file);
    setCustomSongName(name);
    setSoundOn(true);
  }, []);

  const handleClearAudio = useCallback(() => {
    ambientAudio.clearCustomTrack();
    setCustomSongName(null);
  }, []);

  const handlePhotoChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';

      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : null;
        if (!result) return;

        const img = new Image();
        img.onload = () => {
          const maxSide = 880;
          const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.naturalWidth * scale);
          canvas.height = Math.round(img.naturalHeight * scale);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            handleSaveConfig({ ...config, customPortraitDataUrl: canvas.toDataURL('image/jpeg', 0.9) });
          } else {
            handleSaveConfig({ ...config, customPortraitDataUrl: result });
          }
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    },
    [config, handleSaveConfig],
  );

  const isExporting = exportProgress !== null;

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#050507] text-white">
      {/* Dedicated Three.js PBR WebGL Canvas */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0 h-full w-full" />

      {/* Ambient Atmospheric Background Light Orbs behind layered glass */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-10 overflow-hidden transition-opacity duration-1000 ${
          phase === 'portrait' ? 'opacity-20' : phase === 'morph' ? 'opacity-45' : 'opacity-80'
        }`}
      >
        <div className="ambient-orb-crimson absolute -left-24 top-1/4 h-[480px] w-[480px] rounded-full blur-3xl" />
        <div className="ambient-orb-white absolute -right-24 bottom-16 h-[440px] w-[440px] rounded-full blur-3xl" />
      </div>

      {/* Minimal Layered Liquid-Glass Top Controls on 8pt Grid */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 grid grid-cols-8 items-center gap-4 p-4 sm:p-6">
        <div className="pointer-events-auto col-span-3 flex items-center gap-2">
          {phase !== 'intro' && !isExporting && (
            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay from start"
              className="liquid-glass-control flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-white/85 transition-transform hover:scale-105 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="pointer-events-auto col-span-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleStartExport}
            disabled={isExporting}
            aria-label="Export full video"
            title="Export full video (start to end)"
            className="liquid-glass-control text-role-meta inline-flex h-12 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 font-medium text-white/90 transition-transform hover:scale-105 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4 text-[#ef233c]" />
            <span className="hidden sm:inline">Export video</span>
          </button>

          <button
            type="button"
            data-sound-toggle="true"
            onClick={handleToggleSound}
            aria-label={soundOn ? 'Mute music' : 'Play music'}
            className="liquid-glass-control flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-white/85 transition-transform hover:scale-105 hover:text-white"
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            disabled={isExporting}
            aria-label="Customize letter and photo"
            className="liquid-glass-control flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-white/85 transition-transform hover:scale-105 hover:text-white disabled:opacity-50"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Scene 1: Transparent tap layer over 3D PBR Monument Title */}
      {phase === 'intro' && !isExporting && (
        <button
          type="button"
          onClick={() => setPhase('envelope')}
          aria-label={`Continue to envelope for ${config.recipientName}`}
          className="fixed inset-0 z-20 cursor-pointer bg-transparent"
        />
      )}

      {/* Scenes 2 & 3: Layered Glass Bottom Prompt beneath 3D Envelope */}
      {(phase === 'envelope' || phase === 'opening') && (
        <div className="pointer-events-none fixed inset-x-0 bottom-8 z-30 grid grid-cols-8 px-4 sm:bottom-12 sm:px-6">
          <div className="col-span-8 flex flex-col items-center gap-2">
            {phase === 'opening' ? (
              <div
                key="opening-pill"
                className="liquid-glass text-role-heading inline-flex h-12 items-center gap-3 rounded-full px-8 font-mono tracking-wide text-white"
              >
                <span className="text-[#ef233c]" aria-hidden="true">
                  [{spinnerFrame}]
                </span>
                <CodeText
                  text="opening..."
                  delayMs={120}
                  durationMs={1400}
                  mode="decode"
                  scrambleTail={2}
                  persistCursor
                />
              </div>
            ) : (
              <>
                <div
                  key="env-prompt"
                  className="liquid-glass text-role-heading pointer-events-none inline-flex h-14 items-center rounded-full px-8 font-serif italic tracking-wide text-white"
                >
                  <CodeText
                    text="touch my heart ❣️❣️"
                    delayMs={380}
                    durationMs={2100}
                    mode="decode"
                    scrambleTail={2}
                    persistCursor
                  />
                </div>
                <span key="env-hint" className="text-role-meta font-mono text-white/60">
                  <CodeText
                    text="tap the 3D heart on the letterbox"
                    delayMs={1750}
                    durationMs={1750}
                    mode="type"
                    showCursor={false}
                  />
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Scene 3: Editorial Layered Liquid-Glass Code-Editor Letter on 8-Column Grid */}
      {phase === 'letter' && (() => {
        const safeSlug =
          (config.recipientName || 'mi-nina')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'mi-nina';

        // Compute smooth cumulative sequential timings so each line waits gently for the previous one
        const paraTimings: Array<{ delayMs: number; durationMs: number }> = [];
        let cursorMs = 2250;
        for (const line of config.paragraphs) {
          const durationMs = Math.max(2100, Math.min(4200, line.length * 36));
          paraTimings.push({ delayMs: cursorMs, durationMs });
          cursorMs += durationMs + 280;
        }
        const sigDelayMs = cursorMs + 120;

        return (
          <div className="pointer-events-none fixed inset-0 z-30 grid grid-cols-8 items-center gap-4 px-4 py-16 sm:px-6">
            <div
              className={`${
                letterExiting ? 'anim-letter-dissolve' : 'animate-glass-rise'
              } pointer-events-auto col-span-8 flex flex-col items-center sm:col-span-6 sm:col-start-2 lg:col-span-4 lg:col-start-3`}
            >
              <div className="relative w-full max-w-[576px]">
                <div
                  aria-hidden="true"
                  className="glass-backplate absolute -bottom-2 left-2 right-2 top-2 rounded-2xl"
                />

                <article className="liquid-glass-editorial stationery-scroll relative max-h-[78vh] w-full overflow-y-auto rounded-2xl p-6 text-white sm:p-8">
                  <div
                    aria-hidden="true"
                    style={{ animationDelay: '180ms' }}
                    className="anim-rule-draw pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#ef233c]/90 to-transparent"
                  />

                  <div className="relative z-10 flex flex-col gap-5">
                    {/* Editor Tab / File Header */}
                    <div className="relative flex items-center justify-between pb-4">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1.5" aria-hidden="true">
                          <span className="h-2.5 w-2.5 rounded-full bg-[#ef233c]/85" />
                          <span className="h-2.5 w-2.5 rounded-full bg-white/30" />
                          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                        </div>
                        <span className="text-role-meta font-mono text-white/65">
                          <CodeText
                            text={`${safeSlug}.letter · 2027`}
                            delayMs={220}
                            durationMs={1350}
                            mode="decode"
                            scrambleTail={2}
                            showCursor={false}
                          />
                        </span>
                      </div>
                      <span className="text-role-meta font-mono text-[#ff4d6d]">
                        <CodeText
                          text={`for("${config.recipientName}")`}
                          delayMs={550}
                          durationMs={1350}
                          mode="decode"
                          scrambleTail={2}
                          showCursor={false}
                        />
                      </span>
                      <div
                        aria-hidden="true"
                        style={{ animationDelay: '320ms' }}
                        className="anim-rule-draw-left absolute inset-x-0 bottom-0 h-px bg-white/12"
                      />
                    </div>

                    {/* Line 01: Greeting heading */}
                    <div className="grid grid-cols-[2rem_1fr] items-baseline gap-3">
                      <span className="code-line-num text-right" aria-hidden="true">
                        01
                      </span>
                      <h2 className="anim-chrome-shimmer text-role-heading font-serif font-medium tracking-wide text-balance">
                        <CodeText
                          text={config.greetingLine}
                          delayMs={780}
                          durationMs={1750}
                          mode="decode"
                          scrambleTail={2}
                          showCursor
                        />
                      </h2>
                    </div>

                    {/* Lines 02..N: Live-typed letter paragraphs */}
                    <div className="text-role-body space-y-4 font-normal text-[#e6e6eb]/90">
                      {config.paragraphs.map((line, idx) => (
                        <div key={idx} className="grid grid-cols-[2rem_1fr] items-start gap-3">
                          <span className="code-line-num pt-0.5 text-right" aria-hidden="true">
                            {String(idx + 2).padStart(2, '0')}
                          </span>
                          <p
                            className={
                              idx === 0
                                ? 'text-pretty text-white'
                                : 'text-pretty text-[#d4d4dc]/92'
                            }
                          >
                            <CodeText
                              text={line}
                              delayMs={paraTimings[idx].delayMs}
                              durationMs={paraTimings[idx].durationMs}
                              mode="decode"
                              scrambleTail={2}
                              showCursor
                              persistCursor={idx === config.paragraphs.length - 1 && !config.senderName}
                            />
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Footer divider, signature line & Continue action */}
                    <div className="relative flex flex-col gap-4 pt-5 sm:flex-row sm:items-center sm:justify-between">
                      <div
                        aria-hidden="true"
                        style={{ animationDelay: `${sigDelayMs - 140}ms` }}
                        className="anim-rule-draw-left absolute inset-x-0 top-0 h-px bg-white/12"
                      />

                      {config.senderName ? (
                        <div className="grid grid-cols-[2rem_1fr] items-baseline gap-3">
                          <span className="code-line-num text-right" aria-hidden="true">
                            {String(config.paragraphs.length + 2).padStart(2, '0')}
                          </span>
                          <p className="text-role-heading font-serif italic tracking-wide text-white/92">
                            <CodeText
                              text={config.senderName}
                              delayMs={sigDelayMs}
                              durationMs={1750}
                              mode="decode"
                              scrambleTail={2}
                              persistCursor
                            />
                          </p>
                        </div>
                      ) : (
                        <span />
                      )}

                      <button
                        type="button"
                        onClick={handleOpenGift}
                        disabled={letterExiting}
                        className="liquid-glass-crimson text-role-meta group inline-flex h-12 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg px-6 font-mono font-medium tracking-wide text-white transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-80"
                      >
                        <CodeText
                          text="run_surprise()"
                          delayMs={sigDelayMs + 550}
                          durationMs={1250}
                          mode="decode"
                          scrambleTail={2}
                          showCursor={false}
                        />
                        <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                      </button>
                    </div>
                  </div>
                </article>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Scene 3.5: Pre-galaxy swirl caption while the love letter bursts into stars */}
      {phase === 'swirl' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-12 z-30 grid grid-cols-8 px-4 sm:bottom-16 sm:px-6">
          <div className="col-span-8 flex flex-col items-center">
            <div
              key="swirl-pill"
              className="liquid-glass text-role-body inline-flex min-h-12 items-center gap-3 rounded-full px-6 py-2 font-mono tracking-wide text-white"
            >
              <span className="text-[#ef233c]" aria-hidden="true">
                [{spinnerFrame}]
              </span>
              <CodeText
                text="weaving your letter into the stars..."
                delayMs={180}
                durationMs={2200}
                mode="decode"
                scrambleTail={2}
                persistCursor
              />
            </div>
          </div>
        </div>
      )}

      {/* Scene 4: Interactive 3D Love-Letter Spiral Galaxy prompt */}
      {phase === 'galaxy' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-12 z-30 grid grid-cols-8 px-4 sm:bottom-16 sm:px-6">
          <div className="col-span-8 flex flex-col items-center gap-4 text-center">
            <p className="anim-chrome-shimmer text-role-heading font-serif italic tracking-wide">
              <CodeText
                text="your letter, written in stars"
                delayMs={240}
                durationMs={1850}
                mode="decode"
                scrambleTail={2}
                persistCursor
              />
            </p>
            <button
              type="button"
              onClick={handleTriggerMorph}
              className="liquid-glass-crimson text-role-body pointer-events-auto h-14 min-w-[168px] cursor-pointer whitespace-nowrap rounded-full px-10 font-mono font-semibold tracking-wide text-white transition-transform duration-200 hover:scale-[1.06] active:scale-[0.96]"
            >
              <CodeText
                text="decode()"
                delayMs={850}
                durationMs={1200}
                mode="decode"
                scrambleTail={2}
                showCursor={false}
              />
            </button>
            <span className="text-role-meta font-mono text-white/60">
              <CodeText
                text="drag to explore your letter galaxy in 3D"
                delayMs={1400}
                durationMs={1950}
                mode="type"
                showCursor={false}
              />
            </span>
          </div>
        </div>
      )}

      {/* Scene 5: Final Layered Liquid-Glass Portrait Reveal */}
      {phase === 'portrait' && !isExporting && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-30 grid grid-cols-8 px-4 sm:bottom-8 sm:px-6">
          <div className="col-span-8 flex flex-col items-center text-center">
            <h2 className="anim-chrome-shimmer text-role-display font-serif font-semibold italic tracking-wide">
              <CodeText
                text={config.recipientName}
                delayMs={320}
                durationMs={2100}
                mode="decode"
                scrambleTail={2}
                persistCursor
              />
            </h2>

            <p
              className={`text-role-heading mt-2 font-serif italic tracking-wide text-white/90 transition-opacity duration-700 ${
                showSubtitle ? 'opacity-100' : 'opacity-0'
              }`}
              style={{ textShadow: '0 2px 16px rgba(0,0,0,0.9), 0 0 18px rgba(220,20,60,0.35)' }}
            >
              {showSubtitle && (
                <CodeText
                  text={config.portraitSubtitle}
                  delayMs={160}
                  durationMs={2350}
                  mode="type"
                  showCursor
                />
              )}
            </p>

            <div
              className={`liquid-glass pointer-events-auto mt-6 inline-flex flex-wrap items-center justify-center gap-1 rounded-full p-2 transition-all duration-700 ${
                showSubtitle ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
              }`}
            >
              <button
                type="button"
                onClick={handleStartExport}
                className="text-role-meta inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 font-medium text-white transition-colors hover:bg-white/10"
              >
                <Download className="h-4 w-4 text-[#ef233c]" />
                <span>Save video</span>
              </button>
              <span className="text-white/20" aria-hidden="true">
                |
              </span>
              <button
                type="button"
                onClick={handleOpenPhotoPicker}
                className="text-role-meta inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ImagePlus className="h-4 w-4" />
                <span>Use your photo</span>
              </button>
              <span className="text-white/20" aria-hidden="true">
                |
              </span>
              <button
                type="button"
                onClick={handleReplay}
                className="text-role-meta inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Replay</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Export Recording Progress Bar */}
      {isExporting && exportProgress && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
          <div className="liquid-glass pointer-events-auto flex w-full max-w-md flex-col gap-2 rounded-2xl px-6 py-4">
            <div className="flex items-center gap-4">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-role-meta flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-white">
                    Exporting · {exportProgress.label}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-white/75">
                    {exportProgress.percent}%
                  </span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-[#ef233c] transition-[width] duration-150"
                    style={{ width: `${exportProgress.percent}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelExport}
                className="text-role-meta h-10 shrink-0 cursor-pointer rounded-full border border-white/20 px-4 text-white/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                Cancel
              </button>
            </div>
            {exportAudioMode === 'score' && (
              <p className="text-[11px] leading-snug text-white/55">
                Recording with synced winter soundtrack (browsers cannot capture YouTube audio — upload an MP3 in Customize to export that exact song).
              </p>
            )}
          </div>
        </div>
      )}

      {/* Export Completed Confirmation Toast */}
      {!isExporting && exportResult && (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-50 flex justify-center px-4">
          <div className="liquid-glass pointer-events-auto flex items-center gap-4 rounded-full px-6 py-2">
            <Check className="h-4 w-4 shrink-0 text-[#ef233c]" />
            <span className="text-role-meta whitespace-nowrap text-white">
              {exportResult.filename.endsWith('.mp4')
                ? 'MP4 video saved'
                : 'Video saved (WebM — MP4 not supported in this browser)'}
            </span>
            <button
              type="button"
              onClick={() => triggerDownload(exportResult.url, exportResult.filename)}
              className="text-role-meta h-10 cursor-pointer whitespace-nowrap font-medium text-[#ff4d6d] underline-offset-2 hover:underline"
            >
              Download again
            </button>
            <button
              type="button"
              onClick={() => setExportResult(null)}
              aria-label="Dismiss message"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Export Error Toast */}
      {!isExporting && exportError && (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-50 flex justify-center px-4">
          <div className="liquid-glass pointer-events-auto flex items-center gap-3 rounded-full px-6 py-2">
            <span className="text-role-meta text-[#ff4d6d]">{exportError}</span>
            <button
              type="button"
              onClick={() => setExportError(null)}
              aria-label="Dismiss error"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/60 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Hidden client-side photo picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoChange}
        className="hidden"
      />

      {/* Hidden client-side background song picker */}
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.wav,.ogg"
        onChange={handleAudioChange}
        className="hidden"
      />

      {/* Layered liquid-glass customization drawer */}
      <PersonalizeDrawer
        open={drawerOpen}
        config={config}
        customSongName={customSongName}
        onClose={() => setDrawerOpen(false)}
        onSave={handleSaveConfig}
        onPickPhoto={handleOpenPhotoPicker}
        onPickAudio={handleOpenAudioPicker}
        onClearAudio={handleClearAudio}
      />
    </main>
  );
}
