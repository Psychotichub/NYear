import type { LetterConfig, ScenePhase } from '../types/letter';
import { computeCodeTextState, getCodeSpinnerGlyph } from './codeText';

export interface ExportProgress {
  percent: number;
  label: string;
}

export interface ExportResult {
  url: string;
  filename: string;
  mimeType: string;
}

export const EXPORT_WIDTH = 720;
export const EXPORT_HEIGHT = 1280;

// Calm, cinematic full-story timeline (seconds) matching the live site through the full final reveal
export const STORY_TIMELINE: Array<{ phase: ScenePhase; duration: number; label: string }> = [
  { phase: 'intro', duration: 4.6, label: 'Compiling title' },
  { phase: 'envelope', duration: 3.8, label: 'Sealed envelope' },
  { phase: 'opening', duration: 2.2, label: 'Unlocking seal' },
  { phase: 'letter', duration: 16.4, label: 'Coding letter' },
  { phase: 'swirl', duration: 3.9, label: 'Weaving letter galaxy' },
  { phase: 'galaxy', duration: 4.0, label: 'Love-letter galaxy' },
  { phase: 'morph', duration: 2.9, label: 'Decoding matrix' },
  { phase: 'portrait', duration: 8.2, label: 'Final portrait' },
];

export const TOTAL_EXPORT_DURATION = STORY_TIMELINE.reduce((sum, s) => sum + s.duration, 0);

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Smoothly breathing crimson cursor caret (never snaps harshly on/off).
 */
function drawBreathingCaret(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  totalElapsed: number,
): void {
  const pulse = 0.55 + Math.sin(totalElapsed * 4.3) * 0.4;
  ctx.save();
  ctx.globalAlpha *= Math.max(0.14, pulse);
  ctx.fillStyle = '#ef233c';
  ctx.shadowColor = 'rgba(239,35,60,0.85)';
  ctx.shadowBlur = 12;
  ctx.fillRect(x + 3, y, Math.max(3, Math.round(height * 0.16)), height);
  ctx.restore();
}

/**
 * Draws a single line of text with slow, silky-smooth per-character fade-in and
 * calm glyph-decode scramble ahead of the breathing cursor.
 */
function drawCodeLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  progress: number,
  totalElapsed: number,
  opts: {
    color: string;
    scrambleColor?: string;
    font: string;
    align?: CanvasTextAlign;
    mode?: 'type' | 'decode';
    seed?: number;
    showCaret?: boolean;
    persistCaret?: boolean;
    caretHeight?: number;
  },
): void {
  const frame = computeCodeTextState(
    text,
    progress,
    opts.mode ?? 'decode',
    opts.seed ?? 17,
    totalElapsed,
    2,
  );
  if (!frame.resolved && !frame.scramble && !(opts.showCaret && frame.active)) return;

  ctx.save();
  ctx.font = opts.font;
  ctx.textBaseline = 'top';
  const align = opts.align ?? 'left';

  const resolvedW = ctx.measureText(frame.resolved).width;
  const scrambleW = frame.scramble ? ctx.measureText(frame.scramble).width : 0;
  const totalW = resolvedW + scrambleW;

  let drawX = x;
  if (align === 'center') drawX = x - totalW / 2;
  else if (align === 'right') drawX = x - totalW;

  ctx.textAlign = 'left';
  const baseAlpha = ctx.globalAlpha;

  if (frame.settled) {
    ctx.fillStyle = opts.color;
    ctx.fillText(frame.settled, drawX, y);
  }

  let fadeOffset = ctx.measureText(frame.settled).width;
  for (const item of frame.fading) {
    ctx.globalAlpha = baseAlpha * item.alpha;
    ctx.fillStyle = opts.color;
    ctx.fillText(item.char, drawX + fadeOffset, y);
    fadeOffset += ctx.measureText(item.char).width;
  }
  ctx.globalAlpha = baseAlpha;

  if (frame.scramble) {
    ctx.globalAlpha = baseAlpha * 0.78;
    ctx.fillStyle = opts.scrambleColor ?? '#ff4d6d';
    ctx.fillText(frame.scramble, drawX + resolvedW, y);
    ctx.globalAlpha = baseAlpha;
  }

  const wantCaret =
    (opts.showCaret && frame.active) || (opts.persistCaret && frame.done);
  if (wantCaret) {
    const ch = opts.caretHeight ?? 20;
    drawBreathingCaret(ctx, drawX + totalW, y + 2, ch, totalElapsed);
  }
  ctx.restore();
}

/**
 * Draws a wrapped paragraph with calm, continuous live-coding reveal across lines.
 */
function drawCodeParagraph(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  fullLength: number,
  x: number,
  startY: number,
  lineH: number,
  progress: number,
  totalElapsed: number,
  color: string,
  font: string,
  seed: number,
  showCaret: boolean,
): void {
  if (progress <= 0) return;
  const totalChars = Math.max(1, fullLength);
  let consumed = 0;

  ctx.save();
  ctx.font = font;
  ctx.textBaseline = 'top';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineLen = Math.max(1, line.length);
    const startFrac = consumed / totalChars;
    const endFrac = (consumed + lineLen) / totalChars;
    const localP =
      progress >= endFrac
        ? 1
        : progress <= startFrac
          ? 0
          : (progress - startFrac) / Math.max(0.001, endFrac - startFrac);

    if (localP > 0) {
      drawCodeLine(ctx, line, x, startY + i * lineH, localP, totalElapsed, {
        color,
        font,
        mode: 'decode',
        seed: seed + i * 31,
        showCaret: showCaret && localP < 1,
        caretHeight: Math.round(lineH * 0.58),
      });
    }
    consumed += lineLen + 1;
  }

  ctx.restore();
}

/**
 * Composites the live WebGL 3D PBR frame plus calm, smooth live-coding liquid-glass overlays.
 */
export function drawCompositeFrame(
  ctx: CanvasRenderingContext2D,
  webglCanvas: HTMLCanvasElement,
  phase: ScenePhase,
  phaseElapsed: number,
  totalElapsed: number,
  config: LetterConfig,
): void {
  const W = EXPORT_WIDTH;
  const H = EXPORT_HEIGHT;

  // 1. Base obsidian fill + cover-cropped live Three.js WebGL render
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, W, H);

  const srcW = webglCanvas.width;
  const srcH = webglCanvas.height;
  if (srcW > 0 && srcH > 0) {
    const srcAspect = srcW / srcH;
    const dstAspect = W / H;
    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;

    if (srcAspect > dstAspect) {
      sw = srcH * dstAspect;
      sx = (srcW - sw) / 2;
    } else {
      sh = srcW / dstAspect;
      sy = (srcH - sh) / 2;
    }
    ctx.drawImage(webglCanvas, sx, sy, sw, sh, 0, 0, W, H);
  }

  // 2. Subtle breathing ambient background orbs (quiet behind portrait photo)
  const orbScale = phase === 'portrait' ? 0.25 : phase === 'morph' ? 0.5 : 0.65;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const rOrbX = W * (0.18 + Math.sin(totalElapsed * 0.35) * 0.08);
  const rOrbY = H * (0.28 + Math.cos(totalElapsed * 0.28) * 0.06);
  const redGrad = ctx.createRadialGradient(rOrbX, rOrbY, 20, rOrbX, rOrbY, 340);
  redGrad.addColorStop(0, `rgba(220,20,60,${0.18 * orbScale})`);
  redGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = redGrad;
  ctx.fillRect(0, 0, W, H);

  const wOrbX = W * (0.82 + Math.cos(totalElapsed * 0.3) * 0.08);
  const wOrbY = H * (0.76 + Math.sin(totalElapsed * 0.24) * 0.06);
  const wGrad = ctx.createRadialGradient(wOrbX, wOrbY, 20, wOrbX, wOrbY, 300);
  wGrad.addColorStop(0, `rgba(244,244,248,${0.1 * orbScale})`);
  wGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = wGrad;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // 3. Calm, smoothly eased live-coding phase overlays
  if (phase === 'envelope') {
    const a = easeOutCubic(Math.min(1, Math.max(0, (phaseElapsed - 0.15) / 0.75)));
    const yOff = (1 - a) * 14;
    ctx.save();
    ctx.globalAlpha = a;

    const bw = 384;
    const bh = 68;
    const bx = (W - bw) / 2;
    const by = H - 220 + yOff;
    const bgGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    bgGrad.addColorStop(0, 'rgba(255,255,255,0.18)');
    bgGrad.addColorStop(0.5, 'rgba(18,18,22,0.58)');
    bgGrad.addColorStop(1, 'rgba(10,8,12,0.76)');
    drawRoundedRect(ctx, bx, by, bw, bh, 34);
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const pBtn = Math.max(0, Math.min(1, (phaseElapsed - 0.35) / 1.9));
    drawCodeLine(ctx, 'touch my heart ❣️❣️', W / 2, by + 18, pBtn, totalElapsed, {
      color: '#ffffff',
      font: 'italic 500 30px "Cormorant Garamond", Georgia, serif',
      align: 'center',
      mode: 'decode',
      seed: 101,
      showCaret: true,
      persistCaret: true,
      caretHeight: 28,
    });

    const pHint = Math.max(0, Math.min(1, (phaseElapsed - 1.65) / 1.65));
    drawCodeLine(ctx, 'tap the 3D heart on the letterbox', W / 2, by + bh + 22, pHint, totalElapsed, {
      color: 'rgba(255,255,255,0.62)',
      font: '400 17px "IBM Plex Mono", monospace',
      align: 'center',
      mode: 'type',
      showCaret: false,
    });
    ctx.restore();
  }

  if (phase === 'opening') {
    const a = easeOutCubic(Math.min(1, phaseElapsed / 0.55));
    ctx.save();
    ctx.globalAlpha = a;
    const bw = 290;
    const bh = 62;
    const bx = (W - bw) / 2;
    const by = H - 210;
    drawRoundedRect(ctx, bx, by, bw, bh, 31);
    ctx.fillStyle = 'rgba(16,16,20,0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const spin = getCodeSpinnerGlyph(totalElapsed);
    ctx.font = '500 22px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#ef233c';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`[${spin}]`, bx + 36, by + 19);

    const pOpen = Math.max(0, Math.min(1, (phaseElapsed - 0.12) / 1.35));
    drawCodeLine(ctx, 'opening...', bx + 92, by + 19, pOpen, totalElapsed, {
      color: '#ffffff',
      font: '500 22px "IBM Plex Mono", monospace',
      mode: 'decode',
      seed: 202,
      showCaret: true,
      persistCaret: true,
      caretHeight: 22,
    });
    ctx.restore();
  }

  if (phase === 'letter') {
    const cardIn = easeOutCubic(Math.min(1, phaseElapsed / 0.95));
    const exitT = phaseElapsed > 15.65 ? Math.min(1, (phaseElapsed - 15.65) / 0.65) : 0;
    const exitEase = exitT * exitT;
    const cardScale = 1 - exitEase * 0.16;
    const cardYOffset = (1 - cardIn) * 26 - exitEase * 22;
    const cardW = W - 72;
    const padX = 40;
    const padY = 44;
    const gutterW = 42;
    const innerW = cardW - padX * 2;
    const textW = innerW - gutterW;

    const maxCardH = H - 210;
    const chromeH = padY * 2 + 54 + 58 + 92;
    let bodyFontSize = 22;
    let lineH = 36;
    let paraGap = 22;
    let paraBlocks: string[][] = [];
    let totalProseH = 0;

    for (let attempt = 0; attempt < 4; attempt += 1) {
      ctx.font = `400 ${bodyFontSize}px "DM Sans", sans-serif`;
      paraBlocks = config.paragraphs.map((p) => wrapLines(ctx, p, textW));
      totalProseH = paraBlocks.reduce(
        (acc, lines, idx) => acc + lines.length * lineH + (idx > 0 ? paraGap : 0),
        0,
      );
      if (chromeH + totalProseH <= maxCardH || bodyFontSize <= 16) break;
      bodyFontSize -= 2;
      lineH = Math.round(bodyFontSize * 1.56);
      paraGap = Math.max(12, paraGap - 3);
    }
    const bodyFont = `400 ${bodyFontSize}px "DM Sans", sans-serif`;

    const cardH = Math.min(maxCardH, chromeH + totalProseH);
    const cx = 36;
    const cy = (H - cardH) / 2 + cardYOffset;

    ctx.save();
    ctx.globalAlpha = cardIn * (1 - exitEase);
    if (exitEase > 0.001) {
      ctx.translate(W / 2, H / 2);
      ctx.scale(cardScale, cardScale);
      ctx.translate(-W / 2, -H / 2);
    }

    // Layer 1: Offset smoked obsidian glass backplate
    drawRoundedRect(ctx, cx + 10, cy + 12, cardW - 20, cardH, 24);
    ctx.fillStyle = 'rgba(12,12,16,0.58)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Layer 2: Main editorial dark liquid-glass code editor slab
    drawRoundedRect(ctx, cx, cy, cardW, cardH, 24);
    const glassGrad = ctx.createLinearGradient(cx, cy, cx + cardW, cy + cardH);
    glassGrad.addColorStop(0, 'rgba(30,30,36,0.84)');
    glassGrad.addColorStop(0.45, 'rgba(12,12,16,0.9)');
    glassGrad.addColorStop(1, 'rgba(8,8,10,0.94)');
    ctx.fillStyle = glassGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Top animated crimson hairline rule
    const topRuleT = easeOutCubic(Math.min(1, Math.max(0, (phaseElapsed - 0.16) / 1.0)));
    if (topRuleT > 0.01) {
      const rw = (cardW - 100) * topRuleT;
      const rg = ctx.createLinearGradient(W / 2 - rw / 2, cy, W / 2 + rw / 2, cy);
      rg.addColorStop(0, 'rgba(239,35,60,0)');
      rg.addColorStop(0.5, 'rgba(239,35,60,0.95)');
      rg.addColorStop(1, 'rgba(239,35,60,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(W / 2 - rw / 2, cy + 1, rw, 2);
    }

    let cursorY = cy + padY;

    // Editor tab header dots + filename
    const dotColors = ['rgba(239,35,60,0.85)', 'rgba(255,255,255,0.32)', 'rgba(255,255,255,0.16)'];
    dotColors.forEach((col, i) => {
      ctx.beginPath();
      ctx.arc(cx + padX + i * 16 + 5, cursorY + 10, 5, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    });

    const safeSlug =
      (config.recipientName || 'mi-nina')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'mi-nina';

    drawCodeLine(
      ctx,
      `${safeSlug}.letter · 2027`,
      cx + padX + 58,
      cursorY + 1,
      Math.max(0, Math.min(1, (phaseElapsed - 0.2) / 1.25)),
      totalElapsed,
      {
        color: 'rgba(255,255,255,0.68)',
        font: '400 17px "IBM Plex Mono", monospace',
        mode: 'decode',
        seed: 301,
      },
    );

    drawCodeLine(
      ctx,
      `for("${config.recipientName}")`,
      cx + cardW - padX,
      cursorY + 1,
      Math.max(0, Math.min(1, (phaseElapsed - 0.45) / 1.25)),
      totalElapsed,
      {
        color: '#ff4d6d',
        font: '400 17px "IBM Plex Mono", monospace',
        align: 'right',
        mode: 'decode',
        seed: 302,
      },
    );

    // Header divider draw
    const hdrRuleT = easeOutCubic(Math.min(1, Math.max(0, (phaseElapsed - 0.3) / 0.95)));
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(cx + padX, cursorY + 34, innerW * hdrRuleT, 1);

    cursorY += 56;

    // Line 01: Greeting heading
    ctx.font = '400 17px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText('01', cx + padX + gutterW - 14, cursorY + 10);

    const headP = Math.max(0, Math.min(1, (phaseElapsed - 0.65) / 1.65));
    drawCodeLine(ctx, config.greetingLine, cx + padX + gutterW, cursorY, headP, totalElapsed, {
      color: '#ffffff',
      font: '500 34px "Cormorant Garamond", Georgia, serif',
      mode: 'decode',
      seed: 400,
      showCaret: true,
      caretHeight: 30,
    });

    cursorY += 60;

    // Lines 02..N: Unhurried sequential live-decoded paragraphs sized cleanly inside 15.8s slot
    const paraBudgetStart = 1.95;
    const paraBudgetEnd = 12.6;
    const totalChars = Math.max(
      1,
      config.paragraphs.reduce((acc, p) => acc + p.length, 0),
    );
    const paraAvail = paraBudgetEnd - paraBudgetStart;
    let pCursor = paraBudgetStart;

    paraBlocks.forEach((lines, pIdx) => {
      const share = (config.paragraphs[pIdx].length / totalChars) * (paraAvail - paraBlocks.length * 0.25);
      const dur = Math.max(1.85, share);
      const pa = Math.max(0, Math.min(1, (phaseElapsed - pCursor) / dur));

      ctx.font = '400 17px "IBM Plex Mono", monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(String(pIdx + 2).padStart(2, '0'), cx + padX + gutterW - 14, cursorY + 4);

      drawCodeParagraph(
        ctx,
        lines,
        config.paragraphs[pIdx].length,
        cx + padX + gutterW,
        cursorY,
        lineH,
        pa,
        totalElapsed,
        pIdx === 0 ? '#ffffff' : 'rgba(218,218,226,0.92)',
        bodyFont,
        500 + pIdx * 47,
        true,
      );
      pCursor += dur + 0.25;
      cursorY += lines.length * lineH + paraGap;
    });

    // Footer divider, signature, and run_surprise() button
    const footDelay = pCursor + 0.1;
    const fRuleT = easeOutCubic(Math.min(1, Math.max(0, (phaseElapsed - (footDelay - 0.12)) / 0.85)));
    const footY = cy + cardH - padY - 46;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(cx + padX, footY - 22, innerW * fRuleT, 1);

    if (config.senderName) {
      ctx.font = '400 17px "IBM Plex Mono", monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(
        String(paraBlocks.length + 2).padStart(2, '0'),
        cx + padX + gutterW - 14,
        footY + 8,
      );

      const sigP = Math.max(0, Math.min(1, (phaseElapsed - footDelay) / 1.4));
      drawCodeLine(ctx, config.senderName, cx + padX + gutterW, footY + 2, sigP, totalElapsed, {
        color: 'rgba(255,255,255,0.94)',
        font: 'italic 500 26px "Cormorant Garamond", Georgia, serif',
        mode: 'decode',
        seed: 700,
        showCaret: true,
        persistCaret: true,
        caretHeight: 24,
      });
    }

    const btnA = easeOutCubic(Math.min(1, Math.max(0, (phaseElapsed - (footDelay + 0.45)) / 0.7)));
    if (btnA > 0.01) {
      ctx.save();
      ctx.globalAlpha = cardIn * btnA;
      const bw = 200;
      const bh = 46;
      const bx = cx + cardW - padX - bw;
      const by = footY - 5 + (1 - btnA) * 8;
      const bGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      bGrad.addColorStop(0, '#f62e4e');
      bGrad.addColorStop(1, '#990820');
      drawRoundedRect(ctx, bx, by, bw, bh, 12);
      ctx.fillStyle = bGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,198,210,0.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const btnTextP = Math.max(0, Math.min(1, (phaseElapsed - (footDelay + 0.52)) / 1.05));
      drawCodeLine(ctx, 'run_surprise() →', bx + bw / 2, by + 13, btnTextP, totalElapsed, {
        color: '#ffffff',
        font: '500 16px "IBM Plex Mono", monospace',
        align: 'center',
        mode: 'decode',
        seed: 808,
      });
      ctx.restore();
    }

    ctx.restore();
  }

  if (phase === 'swirl') {
    const aIn = easeOutCubic(Math.min(1, Math.max(0, phaseElapsed / 0.55)));
    const aOut = phaseElapsed > 3.2 ? Math.max(0, 1 - (phaseElapsed - 3.2) / 0.55) : 1;
    ctx.save();
    ctx.globalAlpha = aIn * aOut;
    const bw = 532;
    const bh = 62;
    const bx = (W - bw) / 2;
    const by = H - 220;
    const bgGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    bgGrad.addColorStop(0, 'rgba(255,255,255,0.14)');
    bgGrad.addColorStop(0.5, 'rgba(16,16,20,0.68)');
    bgGrad.addColorStop(1, 'rgba(10,8,12,0.78)');
    drawRoundedRect(ctx, bx, by, bw, bh, 31);
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const spin = getCodeSpinnerGlyph(totalElapsed);
    ctx.font = '500 18px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#ef233c';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`[${spin}]`, bx + 28, by + 21);

    const pSwirl = Math.max(0, Math.min(1, (phaseElapsed - 0.18) / 2.2));
    drawCodeLine(
      ctx,
      'weaving your letter into the stars...',
      bx + 76,
      by + 21,
      pSwirl,
      totalElapsed,
      {
        color: '#ffffff',
        font: '500 18px "IBM Plex Mono", monospace',
        mode: 'decode',
        seed: 855,
        showCaret: true,
        persistCaret: true,
        caretHeight: 19,
      },
    );
    ctx.restore();
  }

  if (phase === 'galaxy') {
    const a = easeOutCubic(Math.min(1, Math.max(0, (phaseElapsed - 0.1) / 0.75)));
    ctx.save();
    ctx.globalAlpha = a;

    const pTitle = Math.max(0, Math.min(1, (phaseElapsed - 0.22) / 1.8));
    drawCodeLine(ctx, 'your letter, written in stars', W / 2, H - 310, pTitle, totalElapsed, {
      color: '#ffffff',
      font: 'italic 500 36px "Cormorant Garamond", Georgia, serif',
      align: 'center',
      mode: 'decode',
      seed: 901,
      showCaret: true,
      persistCaret: true,
      caretHeight: 32,
    });

    const bw = 224;
    const bh = 74;
    const bx = (W - bw) / 2;
    const by = H - 246 + (1 - a) * 14;
    const bGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    bGrad.addColorStop(0, '#f62e4e');
    bGrad.addColorStop(1, '#8a0820');
    drawRoundedRect(ctx, bx, by, bw, bh, 37);
    ctx.fillStyle = bGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,198,210,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const pBtn = Math.max(0, Math.min(1, (phaseElapsed - 0.85) / 1.15));
    drawCodeLine(ctx, 'decode()', W / 2, by + 23, pBtn, totalElapsed, {
      color: '#ffffff',
      font: '600 24px "IBM Plex Mono", monospace',
      align: 'center',
      mode: 'decode',
      seed: 902,
    });

    const pHint = Math.max(0, Math.min(1, (phaseElapsed - 1.35) / 1.85));
    drawCodeLine(
      ctx,
      'drag to explore your letter galaxy in 3D',
      W / 2,
      by + bh + 22,
      pHint,
      totalElapsed,
      {
        color: 'rgba(255,255,255,0.6)',
        font: '400 17px "IBM Plex Mono", monospace',
        align: 'center',
        mode: 'type',
      },
    );
    ctx.restore();
  }

  if (phase === 'portrait') {
    const pName = Math.max(0, Math.min(1, (phaseElapsed - 0.32) / 2.05));
    const pSub = Math.max(0, Math.min(1, (phaseElapsed - 1.75) / 2.25));

    ctx.save();
    ctx.shadowColor = 'rgba(220,20,60,0.48)';
    ctx.shadowBlur = 24;
    drawCodeLine(ctx, config.recipientName, W / 2, H - 252, pName, totalElapsed, {
      color: '#ffffff',
      font: 'italic 600 72px "Cormorant Garamond", Georgia, serif',
      align: 'center',
      mode: 'decode',
      seed: 1001,
      showCaret: true,
      persistCaret: true,
      caretHeight: 58,
    });
    ctx.restore();

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.88)';
    ctx.shadowBlur = 14;
    drawCodeLine(ctx, config.portraitSubtitle, W / 2, H - 166, pSub, totalElapsed, {
      color: 'rgba(244,244,248,0.94)',
      font: 'italic 400 32px "Cormorant Garamond", Georgia, serif',
      align: 'center',
      mode: 'type',
      showCaret: true,
      caretHeight: 26,
    });
    ctx.restore();
  }
}

export function pickSupportedMimeType(): { mimeType: string; ext: string } {
  const candidates = [
    // Prefer real native MP4 (H.264 + AAC) across Chrome, Edge, and Safari
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.4d002a,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    // Fallback only if browser has no native MP4 MediaRecorder support
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export function triggerDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    document.body.removeChild(a);
  }, 150);
}
