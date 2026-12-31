export type CodeTextMode = 'type' | 'decode';

const GLYPHS = '01{}[]<>/\\*#;:+=_-~$%&';

function hashChar(seed: number, index: number, tick: number): number {
  let n = Math.imul(seed ^ (index * 374761393) ^ (tick * 668265263), 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return n;
}

/**
 * Silky ease-in-out sine curve so text reveals glide gently instead of snapping linearly.
 */
export function smoothCodeEase(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * c) - 1) / 2;
}

export interface CodeTextFrame {
  /** Fully settled leading characters */
  settled: string;
  /** Up to 3 newest characters gently fading into place */
  fading: Array<{ char: string; alpha: number }>;
  /** Full resolved string (settled + fading joined) */
  resolved: string;
  /** Flickering scrambled code glyphs immediately ahead of the cursor */
  scramble: string;
  /** True while actively typing / decoding (0 < progress < 1) */
  active: boolean;
  /** True once progress >= 1 */
  done: boolean;
}

/**
 * Splits text into visual grapheme clusters so emoji sequences (e.g. ❣️)
 * never tear apart mid-animation.
 */
function splitGraphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (s) => s.segment);
  }
  const units = Array.from(text);
  const out: string[] = [];
  for (let i = 0; i < units.length; i += 1) {
    const ch = units[i];
    if ((ch === '\ufe0f' || ch === '\ufe0e') && out.length > 0) {
      out[out.length - 1] += ch;
    } else {
      out.push(ch);
    }
  }
  return out;
}

/**
 * Slow, smooth deterministic typewriter + glyph-decode reveal shared by both
 * live React UI and the Canvas 2D video exporter.
 */
export function computeCodeTextState(
  text: string,
  progress: number,
  mode: CodeTextMode = 'decode',
  seed = 17,
  scrambleTime = 0,
  tailLength = 2,
): CodeTextFrame {
  const raw = Math.max(0, Math.min(1, progress));
  const graphemes = splitGraphemes(text);
  const len = graphemes.length;

  if (len === 0) {
    return { settled: '', fading: [], resolved: '', scramble: '', active: false, done: true };
  }
  if (raw <= 0) {
    return { settled: '', fading: [], resolved: '', scramble: '', active: false, done: false };
  }
  if (raw >= 1) {
    return { settled: text, fading: [], resolved: text, scramble: '', active: false, done: true };
  }

  // Smooth eased floating-point character cursor position
  const eased = smoothCodeEase(raw);
  const floatHead = eased * (len + 1.5);
  const head = Math.min(len, Math.floor(floatHead));
  const resolved = graphemes.slice(0, head).join('');

  // Softly fade the last 3 characters behind the write head for liquid smoothness
  const fadeWindow = 3.0;
  const settledEnd = Math.max(0, head - Math.ceil(fadeWindow));
  const settled = graphemes.slice(0, settledEnd).join('');
  const fading: Array<{ char: string; alpha: number }> = [];
  for (let i = settledEnd; i < head; i += 1) {
    const age = floatHead - i;
    const alpha = Math.max(0.18, Math.min(1, age / fadeWindow));
    fading.push({ char: graphemes[i], alpha });
  }

  if (mode === 'type' || head >= len) {
    return { settled, fading, resolved, scramble: '', active: true, done: false };
  }

  const remaining = len - head;
  const tail = Math.min(tailLength, remaining);
  // Calm 7Hz glyph transition rate so scramble never looks jittery or harsh
  const tick = Math.floor(scrambleTime * 7);
  let scramble = '';
  for (let i = 0; i < tail; i += 1) {
    const ch = graphemes[head + i];
    if (ch === ' ' || ch === '\n') {
      scramble += ch;
    } else {
      const h = hashChar(seed, head + i, tick);
      scramble += GLYPHS[h % GLYPHS.length];
    }
  }

  return { settled, fading, resolved, scramble, active: true, done: false };
}

/**
 * Returns a calm, looping monospace ASCII spinner glyph for active code states.
 */
export function getCodeSpinnerGlyph(elapsedSec: number): string {
  const frames = ['|', '/', '-', '\\'];
  return frames[Math.floor(elapsedSec * 4.5) % frames.length];
}
