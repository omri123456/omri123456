import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/**
 * Lets the user take or pick a meal photo. `keep` is a small copy for the diary; `send` is a sharper one for recognition,
 * which is not stored. Re-encoding also drops location data from the original.
 * On a phone browser the file chooser offers the camera.
 */
export async function pickMealPhoto(source: 'camera' | 'library'): Promise<{ keep: string; send: string } | null> {
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8 };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  }
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  const jpeg = async (width: number, compress: number) => {
    const ctx = ImageManipulator.manipulate(asset.uri);
    if ((asset.width ?? 0) > width) ctx.resize({ width });
    const out = await (await ctx.renderAsync()).saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
    return out.base64 ? `data:image/jpeg;base64,${out.base64}` : out.uri;
  };
  return { keep: await jpeg(640, 0.7), send: await jpeg(1280, 0.8) };
}
