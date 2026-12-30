import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ImageError, prepareImage, type PreparedImage } from '@/lib/images';
import { colors, fonts, radii } from '@/theme/tokens';

import { Button } from './button';

const SHAPES = {
  wide: { aspect: [16, 9] as [number, number], style: { width: '100%', aspectRatio: 16 / 9 } },
  square: { aspect: [4, 3] as [number, number], style: { width: '100%', aspectRatio: 4 / 3 } },
  round: { aspect: [1, 1] as [number, number], style: { width: 112, height: 112 } },
} as const;

/**
 * Picture slot with two buttons: camera and gallery. The picture is shrunk and stripped of GPS
 * data right here; the parent gets bytes that are ready to upload.
 */
export function PhotoPicker({
  label,
  uri,
  shape,
  onPrepared,
  onError,
}: {
  label: string;
  /** What to show now: the new preview, or the stored picture. */
  uri: string | null;
  shape: keyof typeof SHAPES;
  onPrepared: (image: PreparedImage) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  // A ref, not state: two quick taps arrive before React has re-rendered, so `busy` is still false for
  // the second one. It belongs to this picker only: if a browser never answers a cancelled file dialog,
  // the other pickers keep working and leaving the screen frees this one.
  const opening = useRef(false);
  const spec = SHAPES[shape];

  const pick = async (source: 'camera' | 'library') => {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          onError('Dozvoli kameru u podešavanjima telefona ili izaberi sliku iz galerije.');
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: spec.aspect,
        quality: 1,
        exif: false,
      };
      const res =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      const asset = res.canceled ? null : res.assets[0];
      if (!asset) return;
      onPrepared(await prepareImage(asset));
    } catch (e) {
      onError(e instanceof ImageError ? e.message : 'Slika nije učitana. Pokušaj ponovo.');
    } finally {
      opening.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[styles.slot, spec.style, shape === 'round' && styles.round]}
        accessibilityLabel={uri ? `${label}: izabrana` : `${label}: nije izabrana`}
      >
        {uri ? (
          <Image source={{ uri }} style={styles.image} contentFit="cover" />
        ) : (
          <Text style={styles.empty}>Nema slike</Text>
        )}
      </View>
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button
            label={busy ? 'Obrađujem…' : 'Slikaj kamerom'}
            variant="light"
            disabled={busy}
            onPress={() => void pick('camera')}
          />
        </View>
        <View style={styles.flex}>
          <Button
            label="Iz galerije"
            variant="light"
            disabled={busy}
            onPress={() => void pick('library')}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
  slot: {
    backgroundColor: colors.photo,
    borderRadius: radii.card,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  round: { borderRadius: 56, alignSelf: 'center' },
  image: { width: '100%', height: '100%' },
  empty: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.muted },
  buttons: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
