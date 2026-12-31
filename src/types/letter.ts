export type ScenePhase =
  | 'intro'
  | 'envelope'
  | 'opening'
  | 'letter'
  | 'swirl'
  | 'galaxy'
  | 'morph'
  | 'portrait';

export interface LetterConfig {
  recipientName: string;
  senderName: string;
  greetingLine: string;
  paragraphs: string[];
  portraitSubtitle: string;
  customPortraitDataUrl: string | null;
}

export const DEFAULT_PORTRAIT_URL = '/assets/aistudio/D2CCF5AB-E6A3-4399-8058-E3758336FF74_81991034.jpeg';
export const STORAGE_KEY = 'mi_nina_new_year_letter_v4';

export const DEFAULT_LETTER_CONFIG: LetterConfig = {
  recipientName: 'Mi Nina',
  senderName: 'Hoping to see you tonight',
  greetingLine: 'For Mi Nina, before midnight',
  paragraphs: [
    'We only crossed paths once, yet somehow that single evening left a quiet mark on my entire year.',
    'Some moments take months to matter; with you, one conversation was enough to make time feel different.',
    'I do not need a grand resolution for 2027. I just want a second chapter with you, starting under tonight’s sky.',
    'If midnight grants me one wish, let it be you across from me this New Year’s night. Look up—I kept a piece of that moment in the stars.',
  ],
  portraitSubtitle: 'One meeting was all it took',
  customPortraitDataUrl: null,
};

export function loadLetterConfig(): LetterConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LETTER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LetterConfig>;
    return {
      recipientName:
        typeof parsed.recipientName === 'string' && parsed.recipientName.trim()
          ? parsed.recipientName.trim()
          : DEFAULT_LETTER_CONFIG.recipientName,
      senderName:
        typeof parsed.senderName === 'string'
          ? parsed.senderName.trim()
          : DEFAULT_LETTER_CONFIG.senderName,
      greetingLine:
        typeof parsed.greetingLine === 'string' && parsed.greetingLine.trim()
          ? parsed.greetingLine.trim()
          : DEFAULT_LETTER_CONFIG.greetingLine,
      paragraphs:
        Array.isArray(parsed.paragraphs) && parsed.paragraphs.length > 0
          ? parsed.paragraphs.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          : DEFAULT_LETTER_CONFIG.paragraphs,
      portraitSubtitle:
        typeof parsed.portraitSubtitle === 'string' && parsed.portraitSubtitle.trim()
          ? parsed.portraitSubtitle.trim()
          : DEFAULT_LETTER_CONFIG.portraitSubtitle,
      customPortraitDataUrl:
        typeof parsed.customPortraitDataUrl === 'string' &&
        parsed.customPortraitDataUrl.startsWith('data:image/')
          ? parsed.customPortraitDataUrl
          : null,
    };
  } catch {
    return DEFAULT_LETTER_CONFIG;
  }
}

export function saveLetterConfig(config: LetterConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors cleanly if a very large custom photo is selected
  }
}
