import { useEffect, useMemo, useState } from 'react';
import { computeCodeTextState, type CodeTextMode } from '../lib/codeText';

interface CodeTextProps {
  text: string;
  /** Delay before typing begins (ms) */
  delayMs?: number;
  /** Duration of the reveal animation (ms) */
  durationMs?: number;
  /** 'type' writes clean characters; 'decode' scrambles leading code glyphs */
  mode?: CodeTextMode;
  /** Show softly breathing crimson cursor while typing (or permanently if persistCursor) */
  showCursor?: boolean;
  persistCursor?: boolean;
  /** Tail length of scrambled code glyphs in decode mode */
  scrambleTail?: number;
  className?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function stringSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function CodeText({
  text,
  delayMs = 0,
  durationMs = 2000,
  mode = 'decode',
  showCursor = true,
  persistCursor = false,
  scrambleTail = 2,
  className = '',
}: CodeTextProps) {
  const seed = useMemo(() => stringSeed(text), [text]);
  const [state, setState] = useState(() => ({
    progress: prefersReducedMotion() ? 1 : 0,
    elapsedSec: 0,
  }));

  useEffect(() => {
    if (prefersReducedMotion()) {
      setState({ progress: 1, elapsedSec: 0 });
      return;
    }

    let rafId = 0;
    const startMs = performance.now();
    setState({ progress: 0, elapsedSec: 0 });

    const tick = (now: number) => {
      const elapsedMs = now - startMs;
      const elapsedAfterDelay = elapsedMs - delayMs;

      if (elapsedAfterDelay <= 0) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const progress = Math.min(1, elapsedAfterDelay / Math.max(200, durationMs));
      setState({ progress, elapsedSec: elapsedMs / 1000 });

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [text, delayMs, durationMs]);

  const frame = computeCodeTextState(
    text,
    state.progress,
    mode,
    seed,
    state.elapsedSec,
    scrambleTail,
  );

  const displayCursor = showCursor && (frame.active || (persistCursor && frame.done));

  return (
    <span className={className} aria-label={text}>
      <span aria-hidden="true">
        {frame.settled}
        {frame.fading.map((item, idx) => (
          <span
            key={frame.settled.length + idx}
            style={{ opacity: item.alpha }}
            className="transition-opacity duration-150 ease-out"
          >
            {item.char}
          </span>
        ))}
        {frame.scramble && (
          <span className="font-mono text-[#ff4d6d]/75">{frame.scramble}</span>
        )}
        {displayCursor && (
          <span className="code-caret ml-0.5 inline-block h-[0.9em] w-[0.22em] translate-y-[0.09em] rounded-[1px] bg-[#ef233c] align-baseline" />
        )}
        {!frame.done && (
          <span className="invisible select-none">
            {text.slice(frame.resolved.length + frame.scramble.length)}
          </span>
        )}
      </span>
    </span>
  );
}
