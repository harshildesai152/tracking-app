import { fileExtension, isAudioFile, isDownloadLink, songFromFileName } from '@tracking/core';
import { newId, type MusicRepository } from '@tracking/db';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

/** Songs are kept in the app's own folder, so they play offline and survive cache clean-up. */
const musicDir = () => `${FileSystem.documentDirectory}music/`;

async function ensureDir() {
  await FileSystem.makeDirectoryAsync(musicDir(), { intermediates: true }).catch(() => {});
}

const destFor = (id: string, ext: string) => `${musicDir()}${id}.${ext || 'mp3'}`;

async function sizeOf(path: string): Promise<number | null> {
  const info = await FileSystem.getInfoAsync(path).catch(() => null);
  return info && info.exists && typeof info.size === 'number' ? info.size : null;
}

/** Lets the person pick audio files on their phone and copies each one into the app. Returns how many were added. */
export async function addSongsFromPhone(repo: MusicRepository): Promise<number> {
  const res = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
  if (res.canceled) return 0;
  await ensureDir();
  let added = 0;
  for (const a of res.assets) {
    if (!isAudioFile(a.name, a.mimeType)) continue;
    const id = newId();
    const dest = destFor(id, fileExtension(a.name) || fileExtension(a.uri));
    await FileSystem.copyAsync({ from: a.uri, to: dest });
    const song = songFromFileName(a.name);
    await repo.add({ id, title: song.title, artist: song.artist, filePath: dest, sizeBytes: a.size ?? (await sizeOf(dest)) });
    added++;
  }
  return added;
}

/**
 * Downloads an audio file from a direct link (one that opens the file itself, such as a link
 * ending in .mp3) and keeps it in the app. Links to web pages are refused.
 */
export async function addSongFromLink(repo: MusicRepository, link: string, onProgress?: (share: number) => void): Promise<string> {
  const url = link.trim();
  if (!isDownloadLink(url)) throw new Error('Paste a link that starts with https://');
  await ensureDir();
  const id = newId();
  const tmp = `${musicDir()}${id}.part`;
  const task = FileSystem.createDownloadResumable(url, tmp, {}, (p) => {
    if (p.totalBytesExpectedToWrite > 0) onProgress?.(p.totalBytesWritten / p.totalBytesExpectedToWrite);
  });
  let res: FileSystem.FileSystemDownloadResult | undefined;
  try {
    res = await task.downloadAsync();
  } catch {
    await FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => {});
    throw new Error("The song couldn't be downloaded. Check the link and your connection.");
  }
  const headers = Object.fromEntries(Object.entries(res?.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const type = headers['content-type'] ?? null;
  if (!res || res.status < 200 || res.status >= 300) {
    await FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => {});
    throw new Error(`The link answered with an error (${res?.status ?? 'no answer'}).`);
  }
  if (!isAudioFile(url, type)) {
    await FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => {});
    throw new Error("That link opens a web page, not an audio file. Use a link that opens the song file itself, such as one ending in .mp3.");
  }
  const disposition = headers['content-disposition'] ?? '';
  const named = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1];
  const name = named ?? url;
  const ext = fileExtension(name) || fileExtension(url) || extFromType(type);
  const dest = destFor(id, ext);
  await FileSystem.moveAsync({ from: tmp, to: dest });
  const song = songFromFileName(name);
  await repo.add({ id, title: song.title, artist: song.artist, filePath: dest, sizeBytes: await sizeOf(dest) });
  return id;
}

function extFromType(type: string | null): string {
  const t = (type ?? '').toLowerCase();
  if (t.includes('mpeg') || t.includes('mp3')) return 'mp3';
  if (t.includes('mp4') || t.includes('m4a') || t.includes('aac')) return 'm4a';
  if (t.includes('ogg')) return 'ogg';
  if (t.includes('wav')) return 'wav';
  if (t.includes('flac')) return 'flac';
  if (t.includes('webm')) return 'webm';
  return 'mp3';
}

/** Removes a song and its file. */
export async function deleteSong(repo: MusicRepository, id: string): Promise<void> {
  const t = await repo.get(id);
  await repo.remove(id);
  if (t) await FileSystem.deleteAsync(t.filePath, { idempotent: true }).catch(() => {});
}

/** Space the saved songs take on the phone, in bytes. */
export async function musicStorageBytes(): Promise<number> {
  const dir = musicDir();
  const names = await FileSystem.readDirectoryAsync(dir).catch(() => [] as string[]);
  let total = 0;
  for (const n of names) total += (await sizeOf(dir + n)) ?? 0;
  return total;
}
