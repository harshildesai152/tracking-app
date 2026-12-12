import { serializeGpx, type GpxDocument } from '@tracking/core';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

const safeName = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'route';

/** Writes a GPX file to the app's cache folder and opens the phone's share sheet. Nothing is uploaded by the app. */
export async function shareGpx(doc: GpxDocument, name: string): Promise<void> {
  const path = `${FileSystem.cacheDirectory}${safeName(name)}.gpx`;
  await FileSystem.writeAsStringAsync(path, serializeGpx(doc), { encoding: FileSystem.EncodingType.UTF8 });
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone.');
  await Sharing.shareAsync(path, { mimeType: 'application/gpx+xml', dialogTitle: `Share ${name}`, UTI: 'com.topografix.gpx' });
}

export async function shareTextFile(text: string, fileName: string, mimeType: string): Promise<void> {
  const path = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(path, text, { encoding: FileSystem.EncodingType.UTF8 });
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone.');
  await Sharing.shareAsync(path, { mimeType, dialogTitle: `Share ${fileName}` });
}
