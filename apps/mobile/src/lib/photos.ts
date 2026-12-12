import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';

/** Takes or picks a photo and copies it into the app's own folder so it survives cache clean-up. */
export async function pickPhoto(source: 'camera' | 'library'): Promise<string | null> {
  if (source === 'camera') {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error('Camera permission is off. Turn it on in your phone settings to take photos.');
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.8 };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  const asset = res.canceled ? null : res.assets[0];
  if (!asset) return null;
  const dir = `${FileSystem.documentDirectory}photos/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const ext = asset.uri.split('.').pop()?.split('?')[0] || 'jpg';
  const dest = `${dir}${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  await FileSystem.copyAsync({ from: asset.uri, to: dest });
  return dest;
}

export async function deletePhotoFile(path: string) {
  await FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {});
}
