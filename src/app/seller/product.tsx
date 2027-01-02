import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useCatalog } from '@/data/catalog-provider';
import { PRODUCT_NAME_MAX, UNIT_MAX } from '@/data/limits';
import { saveProduct, validateProduct, type SaveAttempt } from '@/data/seller';
import type { OwnFarm, Product } from '@/data/types';
import { centsToInput, parseEurToCents } from '@/lib/format';
import type { PreparedImage } from '@/lib/images';
import { useAuth } from '@/state/auth';
import { useSeller } from '@/state/seller';
import { categories, colors, fonts, radii, shadow, type CategoryId } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { PhotoPicker } from '@/ui/photo-picker';
import { SellerScreen } from '@/ui/seller-screen';
import { Squish } from '@/ui/squish';
import { TextField } from '@/ui/text-field';
import { Body } from '@/ui/text';

const UNIT_HINTS = ['kg', 'kom', 'l', 'tegla', '10 kom'];

export default function ProductFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { state, reload } = useSeller();

  if (state.status === 'loading') {
    return (
      <SellerScreen title="Proizvod" back="/seller/products">
        <Body muted>Učitavam…</Body>
      </SellerScreen>
    );
  }
  if (state.status === 'error') {
    return (
      <SellerScreen title="Proizvod" back="/seller/products">
        <Body muted>Ne mogu da učitam podatke. Provjeri vezu i pokušaj ponovo.</Body>
        <Button label="Pokušaj ponovo" onPress={() => void reload()} />
      </SellerScreen>
    );
  }
  if (!state.farm) return <Redirect href="/seller/farm" />;
  const existing = id ? (state.products.find((p) => p.id === id) ?? null) : null;
  if (id && !existing) {
    return (
      <SellerScreen title="Proizvod" back="/seller/products">
        <Body muted>Ovaj proizvod ne postoji.</Body>
        <Button label="Moji proizvodi" onPress={() => router.replace('/seller/products')} />
      </SellerScreen>
    );
  }
  return <ProductForm farm={state.farm} existing={existing} />;
}

function ProductForm({ farm, existing }: { farm: OwnFarm; existing: Product | null }) {
  const { client } = useAuth();
  const { reload } = useSeller();
  const { refresh } = useCatalog();

  const [name, setName] = useState(existing?.name ?? '');
  const [category, setCategory] = useState<CategoryId | null>(existing?.category ?? null);
  const [price, setPrice] = useState(existing ? centsToInput(existing.priceCents) : '');
  const [unit, setUnit] = useState(existing?.unit ?? '');
  const [photo, setPhoto] = useState<PreparedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // remembers the uploaded picture between presses, so a repeated save cannot add a second product
  const attempt = useRef<SaveAttempt>({});

  const save = async () => {
    if (busy || !client) return;
    setError(null);
    const input = { name, category, priceCents: parseEurToCents(price), unit };
    const problem = validateProduct(input, !!photo || !!existing?.photoUrl);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await saveProduct(client, farm.id, existing, input, photo, attempt.current);
      await reload();
      refresh();
      router.replace('/seller/products');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Proizvod nije sačuvan. Pokušaj ponovo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SellerScreen title={existing ? 'Izmijeni proizvod' : 'Novi proizvod'} back="/seller/products">
      <PhotoPicker
        label="Fotografija proizvoda"
        shape="square"
        uri={photo?.previewUri ?? existing?.photoUrl ?? null}
        onPrepared={(p) => {
          setError(null);
          setPhoto(p);
        }}
        onError={setError}
      />
      <TextField
        label="Naziv"
        value={name}
        onChangeText={setName}
        maxLength={PRODUCT_NAME_MAX}
        limitHint
      />

      <View style={styles.block}>
        <Text style={styles.label}>Kategorija</Text>
        <View style={styles.chips}>
          {categories.map((c) => {
            const selected = category === c.id;
            return (
              <Squish
                key={c.id}
                accessibilityRole="button"
                accessibilityLabel={`Kategorija: ${c.label}`}
                accessibilityState={{ selected }}
                onPress={() => setCategory(c.id)}
                style={[styles.chip, selected && styles.chipOn]}
              >
                <Text style={styles.chipText}>{c.label}</Text>
              </Squish>
            );
          })}
        </View>
      </View>

      <TextField
        label="Cijena (€)"
        value={price}
        onChangeText={setPrice}
        keyboardType="decimal-pad"
        placeholder="9,50"
        maxLength={8}
      />
      <View style={styles.block}>
        <TextField
          label="Jedinica"
          value={unit}
          onChangeText={setUnit}
          placeholder="kg, kom, tegla 450 g"
          maxLength={UNIT_MAX}
          limitHint
        />
        <View style={styles.chips}>
          {UNIT_HINTS.map((u) => (
            <Squish
              key={u}
              accessibilityRole="button"
              accessibilityLabel={`Jedinica: ${u}`}
              onPress={() => setUnit(u)}
              style={styles.chip}
            >
              <Text style={styles.chipText}>{u}</Text>
            </Squish>
          ))}
        </View>
      </View>

      {error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <Button
        label={busy ? 'Čuvam…' : existing ? 'Sačuvaj izmjene' : 'Dodaj proizvod'}
        disabled={busy}
        onPress={() => void save()}
      />
    </SellerScreen>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  label: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    height: 40,
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: 'transparent',
    ...shadow.soft,
  },
  chipOn: { backgroundColor: colors.mint, borderColor: colors.deepGreen },
  chipText: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
  error: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.danger },
});
