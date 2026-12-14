/** Small helpers for the music player: song names, file kinds and times. */

/** File endings the phone's player can play. */
export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'mp4', 'amr', '3gp', 'mka', 'weba', 'webm'] as const;

/** The lower-case file ending of a file name or link, without the dot; '' when there is none. */
export function fileExtension(nameOrUrl: string): string {
  const path = nameOrUrl.split(/[?#]/)[0] ?? '';
  const last = path.split('/').pop() ?? '';
  const dot = last.lastIndexOf('.');
  return dot > 0 ? last.slice(dot + 1).toLowerCase() : '';
}

/**
 * Whether a downloaded or picked file is audio, from its content type and its name.
 * Web pages (text/html) and other files are refused, so a link to a video site's page is not saved.
 */
export function isAudioFile(name: string, mimeType?: string | null): boolean {
  const mime = (mimeType ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  if (mime.startsWith('audio/')) return true;
  if (mime.startsWith('text/') || mime.startsWith('image/') || mime === 'application/json' || mime === 'application/xhtml+xml') return false;
  return (AUDIO_EXTENSIONS as readonly string[]).includes(fileExtension(name));
}

/** A link the music player may download: a plain http or https address. */
export function isDownloadLink(text: string): boolean {
  try {
    const u = new URL(text.trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * A song's title and artist from its file name: "Artist - Title.mp3" gives both,
 * underscores become spaces and a leading track number is dropped.
 */
export function songFromFileName(name: string): { title: string; artist: string } {
  let base = decodeSafe((name.split(/[?#]/)[0] ?? '').split('/').pop() ?? '');
  const dot = base.lastIndexOf('.');
  if (dot > 0) base = base.slice(0, dot);
  base = base.replace(/[_+]+/g, ' ').replace(/\s+/g, ' ').trim();
  base = base.replace(/^\d{1,3}\s*[-.)]\s*/, '');
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2 && parts[0] && parts.slice(1).join(' - ')) {
    return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  }
  return { title: base || 'Untitled song', artist: '' };
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** A song time as m:ss, or h:mm:ss from an hour. */
export function songTime(seconds: number | null | undefined): string {
  const t = Math.max(0, Math.floor(Number.isFinite(seconds ?? NaN) ? (seconds as number) : 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Index of the song after `index` in a list of `count`, going back to the first after the last. */
export function nextIndex(index: number, count: number): number {
  return count <= 0 ? -1 : (index + 1) % count;
}

/** Index of the song before `index`, going to the last from the first. */
export function previousIndex(index: number, count: number): number {
  return count <= 0 ? -1 : (index - 1 + count) % count;
}
