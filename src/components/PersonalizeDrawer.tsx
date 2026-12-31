import { useEffect, useState, type FormEvent } from 'react';
import { ImagePlus, Music, RotateCcw, X } from 'lucide-react';
import { ambientAudio, PERMANENT_YT_TITLE } from '../lib/ambientAudio';
import type { LetterConfig } from '../types/letter';
import { DEFAULT_LETTER_CONFIG, DEFAULT_PORTRAIT_URL } from '../types/letter';

interface PersonalizeDrawerProps {
  open: boolean;
  config: LetterConfig;
  customSongName: string | null;
  onClose: () => void;
  onSave: (next: LetterConfig) => void;
  onPickPhoto: () => void;
  onPickAudio: () => void;
  onClearAudio: () => void;
}

export function PersonalizeDrawer({
  open,
  config,
  customSongName,
  onClose,
  onSave,
  onPickPhoto,
  onPickAudio,
  onClearAudio,
}: PersonalizeDrawerProps) {
  const [recipientName, setRecipientName] = useState(config.recipientName);
  const [senderName, setSenderName] = useState(config.senderName);
  const [greetingLine, setGreetingLine] = useState(config.greetingLine);
  const [letterBody, setLetterBody] = useState(config.paragraphs.join('\n\n'));
  const [portraitSubtitle, setPortraitSubtitle] = useState(config.portraitSubtitle);
  const [usingFallback, setUsingFallback] = useState(() => ambientAudio.isUsingFallbackSynth());

  useEffect(() => {
    return ambientAudio.subscribeFallbackChange(setUsingFallback);
  }, []);

  useEffect(() => {
    if (open) {
      setRecipientName(config.recipientName);
      setSenderName(config.senderName);
      setGreetingLine(config.greetingLine);
      setLetterBody(config.paragraphs.join('\n\n'));
      setPortraitSubtitle(config.portraitSubtitle);
    }
  }, [open, config]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanedParagraphs = letterBody
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    onSave({
      ...config,
      recipientName: recipientName.trim() || DEFAULT_LETTER_CONFIG.recipientName,
      senderName: senderName.trim(),
      greetingLine: greetingLine.trim() || DEFAULT_LETTER_CONFIG.greetingLine,
      paragraphs: cleanedParagraphs.length > 0 ? cleanedParagraphs : DEFAULT_LETTER_CONFIG.paragraphs,
      portraitSubtitle: portraitSubtitle.trim() || DEFAULT_LETTER_CONFIG.portraitSubtitle,
    });
    onClose();
  };

  const handleReset = () => {
    onSave(DEFAULT_LETTER_CONFIG);
    onClose();
  };

  const previewUrl = config.customPortraitDataUrl || DEFAULT_PORTRAIT_URL;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Customize letter"
    >
      <div className="liquid-glass flex h-full w-full max-w-md flex-col rounded-none border-y-0 border-r-0 text-white">
        <div className="flex items-center justify-between border-b border-white/15 p-6">
          <h2 className="pbr-text-chrome text-role-heading font-serif italic tracking-wide">
            Customize letter
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="liquid-glass-control flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-white/80 transition-colors hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stationery-scroll flex-1 space-y-6 overflow-y-auto p-6">
          {/* Portrait upload on 8pt spacing */}
          <div className="space-y-2">
            <label className="text-role-meta block font-medium tracking-wide text-white/75">
              Galaxy portrait photo
            </label>
            <div className="flex items-center gap-4">
              <div
                key={previewUrl}
                className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg border border-white/25 bg-black/80 shadow-inner"
              >
                <img
                  src={previewUrl}
                  alt={config.recipientName}
                  referrerPolicy="no-referrer"
                  className="anim-code-scan-img h-full w-full object-cover"
                />
                <div aria-hidden="true" className="code-scanlines pointer-events-none absolute inset-0 opacity-60" />
                <div aria-hidden="true" className="anim-code-scan-beam" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onPickPhoto}
                  className="liquid-glass-control text-role-meta inline-flex h-12 cursor-pointer items-center gap-2 rounded-full px-6 font-medium text-white transition-transform hover:scale-[1.02]"
                >
                  <ImagePlus className="h-4 w-4 text-[#ef233c]" />
                  <span>Change photo</span>
                </button>
                {config.customPortraitDataUrl && (
                  <button
                    type="button"
                    onClick={() => onSave({ ...config, customPortraitDataUrl: null })}
                    className="text-role-meta inline-flex h-12 cursor-pointer items-center px-2 text-white/65 underline-offset-2 hover:text-white hover:underline"
                  >
                    Restore photo
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Background song on 8pt spacing */}
          <div className="space-y-2 border-t border-white/10 pt-5">
            <label className="text-role-meta block font-medium tracking-wide text-white/75">
              Background song
            </label>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-black/35 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5">
                  <Music className="h-4 w-4 text-[#ef233c]" />
                </div>
                <div className="min-w-0">
                  <p className="text-role-meta truncate font-medium text-white">
                    {customSongName ?? (usingFallback ? 'Built-in winter music box' : PERMANENT_YT_TITLE)}
                  </p>
                  <p className="text-role-meta truncate text-white/55">
                    {customSongName
                      ? 'Playing & included in video export'
                      : usingFallback
                        ? 'Fallback playing (YouTube embed unavailable)'
                        : 'Permanent background music (music only)'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={onPickAudio}
                  className="liquid-glass-control text-role-meta inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 font-medium text-white transition-transform hover:scale-[1.02]"
                >
                  <span>{customSongName ? 'Change' : 'Choose song'}</span>
                </button>
                {customSongName && (
                  <button
                    type="button"
                    onClick={onClearAudio}
                    className="text-role-meta inline-flex h-10 cursor-pointer items-center px-1 text-white/65 underline-offset-2 hover:text-white hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-2">
              <span className="text-role-meta font-medium text-white/75">Recipient name</span>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                maxLength={40}
                className="text-role-body h-12 w-full rounded-lg border border-white/18 bg-black/45 px-4 text-white placeholder:text-white/35 focus:border-[#ef233c] focus:outline-none"
              />
            </label>

            <label className="block space-y-2">
              <span className="text-role-meta font-medium text-white/75">Signed by</span>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                maxLength={40}
                placeholder="Hoping to see you tonight"
                className="text-role-body h-12 w-full rounded-lg border border-white/18 bg-black/45 px-4 text-white placeholder:text-white/35 focus:border-[#ef233c] focus:outline-none"
              />
            </label>
          </div>

          <label className="block space-y-2">
            <span className="text-role-meta font-medium text-white/75">Letter greeting</span>
            <input
              type="text"
              value={greetingLine}
              onChange={(e) => setGreetingLine(e.target.value)}
              maxLength={80}
              className="text-role-body h-12 w-full rounded-lg border border-white/18 bg-black/45 px-4 text-white focus:border-[#ef233c] focus:outline-none"
            />
          </label>

          <label className="block space-y-2">
            <span className="text-role-meta font-medium text-white/75">
              Letter message (blank line between paragraphs)
            </span>
            <textarea
              value={letterBody}
              onChange={(e) => setLetterBody(e.target.value)}
              rows={6}
              className="text-role-body w-full resize-none rounded-lg border border-white/18 bg-black/45 p-4 text-white focus:border-[#ef233c] focus:outline-none"
            />
          </label>

          <label className="block space-y-2">
            <span className="text-role-meta font-medium text-white/75">Portrait caption</span>
            <input
              type="text"
              value={portraitSubtitle}
              onChange={(e) => setPortraitSubtitle(e.target.value)}
              maxLength={80}
              className="text-role-body h-12 w-full rounded-lg border border-white/18 bg-black/45 px-4 text-white focus:border-[#ef233c] focus:outline-none"
            />
          </label>

          <div className="flex items-center justify-between border-t border-white/15 pt-6">
            <button
              type="button"
              onClick={handleReset}
              className="text-role-meta inline-flex h-12 cursor-pointer items-center gap-2 rounded-full px-4 text-white/70 transition-colors hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset defaults</span>
            </button>

            <button
              type="submit"
              className="liquid-glass-crimson text-role-body h-12 cursor-pointer rounded-full px-6 font-semibold text-white transition-transform hover:scale-[1.03] active:scale-[0.97]"
            >
              Save changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
