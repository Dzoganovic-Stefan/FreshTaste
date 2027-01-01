import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useCatalog } from '@/data/catalog-provider';
import { ADDRESS_MAX, FARM_NAME_MAX, TOWN_MAX } from '@/data/limits';
import { saveFarm, validateFarm, type FarmInput } from '@/data/seller';
import type { OwnFarm } from '@/data/types';
import type { LatLng } from '@/lib/geo';
import type { PreparedImage } from '@/lib/images';
import { pickupLabel, WEEK_DAYS } from '@/lib/pickup';
import { TOWNS } from '@/lib/towns';
import { useAuth } from '@/state/auth';
import { useSeller } from '@/state/seller';
import { colors, fonts, radii, shadow } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { NavIcon } from '@/ui/nav-icon';
import { PhotoPicker } from '@/ui/photo-picker';
import { SellerScreen } from '@/ui/seller-screen';
import { Squish } from '@/ui/squish';
import { Tag } from '@/ui/tag';
import { TextField } from '@/ui/text-field';
import { Body } from '@/ui/text';

export default function MyFarmScreen() {
  const { state, reload } = useSeller();
  if (state.status === 'loading') {
    return (
      <SellerScreen title="Moja farma">
        <Body muted>Učitavam farmu…</Body>
      </SellerScreen>
    );
  }
  if (state.status === 'error') {
    return (
      <SellerScreen title="Moja farma">
        <Body muted>Ne mogu da učitam tvoju farmu. Provjeri vezu i pokušaj ponovo.</Body>
        <Button label="Pokušaj ponovo" onPress={() => void reload()} />
      </SellerScreen>
    );
  }
  return <FarmForm farm={state.farm} />;
}

const PICKUP_DEFAULT = { days: [6], fromHour: 9, toHour: 13 };

function FarmForm({ farm }: { farm: OwnFarm | null }) {
  const { client, user } = useAuth();
  const { reload } = useSeller();
  const { refresh } = useCatalog();

  const [name, setName] = useState(farm?.name ?? '');
  const [town, setTown] = useState(farm?.town ?? '');
  const [address, setAddress] = useState(farm?.pickupAddress ?? '');
  const [location, setLocation] = useState<LatLng | null>(farm?.location ?? null);
  const [locationNote, setLocationNote] = useState<string | null>(
    farm ? 'Sačuvana lokacija farme.' : null,
  );
  const [townsOpen, setTownsOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [pickup, setPickup] = useState(farm?.pickup ?? PICKUP_DEFAULT);
  const [logo, setLogo] = useState<PreparedImage | null>(null);
  const [cover, setCover] = useState<PreparedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const input = (): FarmInput => ({
    name,
    town,
    location,
    pickupAddress: address,
    pickup,
  });

  const takeMyLocation = async () => {
    setError(null);
    setLocating(true);
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) {
        setError('Nemam dozvolu za lokaciju. Izaberi mjesto sa liste.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setLocationNote('Lokacija uzeta sa telefona.');
    } catch {
      setError('Ne mogu da odredim lokaciju. Izaberi mjesto sa liste.');
    } finally {
      setLocating(false);
    }
  };

  const pickTown = (t: (typeof TOWNS)[number]) => {
    setLocation(t.location);
    setTown((cur) => (cur.trim() ? cur : t.name));
    setLocationNote(`Lokacija: središte mjesta ${t.name}.`);
    setTownsOpen(false);
    setError(null);
  };

  const toggleDay = (day: number) =>
    setPickup((p) => ({
      ...p,
      days: p.days.includes(day) ? p.days.filter((d) => d !== day) : [...p.days, day],
    }));

  const save = async () => {
    if (busy || !client || !user) return;
    setError(null);
    setDone(null);
    const problem = validateFarm(input());
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      const result = await saveFarm(client, user.id, farm, input(), { logo, cover });
      // a picture that was not saved stays selected, so the next press sends it again
      if (!result.imageError) {
        setLogo(null);
        setCover(null);
      }
      await reload();
      refresh();
      if (result.imageError) {
        setError(`Farma je sačuvana, ali slika nije: ${result.imageError}`);
      } else {
        setDone(
          result.farm.approved
            ? 'Farma je sačuvana.'
            : 'Farma je sačuvana. Čeka odobrenje: dok je ne odobrimo, vidiš je samo ti.',
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Farma nije sačuvana. Pokušaj ponovo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SellerScreen title="Moja farma">
      {!farm && (
        <Body muted>
          Prvo napravi svoju farmu, pa onda dodaj proizvode. Poslije čuvanja farma čeka naše
          odobrenje.
        </Body>
      )}
      {farm && (
        <View style={styles.status} accessibilityLabel="Status farme">
          <Tag
            label={farm.approved ? 'Odobrena' : 'Čeka odobrenje'}
            color={farm.approved ? colors.mint : colors.sunny}
          />
          <Body muted style={styles.statusText}>
            {farm.approved
              ? 'Kupci vide tvoju farmu i proizvode.'
              : 'Dok farmu ne odobrimo, vidiš je samo ti i niko ne može da naruči od nje.'}
          </Body>
        </View>
      )}

      <PhotoPicker
        label="Naslovna fotografija"
        shape="wide"
        uri={cover?.previewUri ?? farm?.coverUrl ?? null}
        onPrepared={(p) => {
          setError(null);
          setCover(p);
        }}
        onError={setError}
      />
      <PhotoPicker
        label="Logo farme"
        shape="round"
        uri={logo?.previewUri ?? farm?.logoUrl ?? null}
        onPrepared={(p) => {
          setError(null);
          setLogo(p);
        }}
        onError={setError}
      />

      <TextField
        label="Naziv farme"
        value={name}
        onChangeText={setName}
        maxLength={FARM_NAME_MAX}
        limitHint
      />
      <TextField
        label="Mjesto"
        value={town}
        onChangeText={setTown}
        maxLength={TOWN_MAX}
        limitHint
      />
      <TextField
        label="Adresa za preuzimanje"
        value={address}
        onChangeText={setAddress}
        maxLength={ADDRESS_MAX}
        limitHint
      />

      <View style={styles.block}>
        <Text style={styles.label}>Lokacija farme</Text>
        <Body muted style={styles.small}>
          {location
            ? `${locationNote ?? 'Lokacija je izabrana.'} (${location.lat.toFixed(3)}, ${location.lng.toFixed(3)})`
            : 'Lokacija još nije izabrana.'}
        </Body>
        <Button
          label={locating ? 'Tražim lokaciju…' : 'Uzmi moju lokaciju'}
          variant="light"
          disabled={locating}
          onPress={() => void takeMyLocation()}
        />
        <Body muted style={styles.small}>
          Koristi ovo samo ako si sada na farmi. Možda nisi na farmi dok popunjavaš podatke, pa
          uvijek možeš i da izabereš mjesto sa liste.
        </Body>
        <Button
          label={townsOpen ? 'Zatvori listu mjesta' : 'Izaberi mjesto sa liste'}
          variant="light"
          onPress={() => setTownsOpen((o) => !o)}
        />
        {townsOpen && (
          <View style={styles.chips}>
            {TOWNS.map((t) => (
              <Squish
                key={t.name}
                accessibilityRole="button"
                accessibilityLabel={`Mjesto: ${t.name}`}
                onPress={() => pickTown(t)}
                style={styles.chip}
              >
                <Text style={styles.chipText}>{t.name}</Text>
              </Squish>
            ))}
          </View>
        )}
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>Dani preuzimanja</Text>
        <View style={styles.chips}>
          {WEEK_DAYS.map((d) => {
            const selected = pickup.days.includes(d.day);
            return (
              <Squish
                key={d.day}
                accessibilityRole="button"
                accessibilityLabel={`Dan: ${d.short}`}
                accessibilityState={{ selected }}
                onPress={() => toggleDay(d.day)}
                style={[styles.chip, selected && styles.chipOn]}
              >
                <Text style={styles.chipText}>{d.short}</Text>
              </Squish>
            );
          })}
        </View>
        <View style={styles.hours}>
          <Stepper
            label="Od sata"
            value={pickup.fromHour}
            min={0}
            max={23}
            onChange={(v) => setPickup((p) => ({ ...p, fromHour: v }))}
          />
          <Stepper
            label="Do sata"
            value={pickup.toHour}
            min={1}
            max={24}
            onChange={(v) => setPickup((p) => ({ ...p, toHour: v }))}
          />
        </View>
        {pickup.days.length > 0 && pickup.toHour > pickup.fromHour && (
          <Body muted style={styles.small}>
            Kupci vide: {pickupLabel(pickup)}
          </Body>
        )}
      </View>

      {error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      {done && <Text style={styles.done}>{done}</Text>}
      <Button
        label={busy ? 'Čuvam…' : farm ? 'Sačuvaj farmu' : 'Napravi farmu'}
        disabled={busy}
        onPress={() => void save()}
      />
      {farm && (
        <Button
          label="Moji proizvodi"
          variant="light"
          onPress={() => router.push('/seller/products')}
        />
      )}
    </SellerScreen>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.stepperRow}>
        <Squish
          accessibilityRole="button"
          accessibilityLabel={`${label}: manje`}
          onPress={() => onChange(Math.max(min, value - 1))}
          style={styles.stepBtn}
        >
          <NavIcon name="minus" color={colors.ink} size={18} />
        </Squish>
        <Text style={styles.stepValue} accessibilityLabel={`${label}: ${value}`}>
          {value}
        </Text>
        <Squish
          accessibilityRole="button"
          accessibilityLabel={`${label}: više`}
          onPress={() => onChange(Math.min(max, value + 1))}
          style={styles.stepBtn}
        >
          <NavIcon name="plus" color={colors.ink} size={18} />
        </Squish>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  status: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 14,
    gap: 8,
    ...shadow.soft,
  },
  statusText: { fontSize: 14 },
  block: { gap: 8 },
  label: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
  small: { fontSize: 13 },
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
  hours: { flexDirection: 'row', gap: 16 },
  stepper: { flex: 1, gap: 6 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { fontFamily: fonts.bodyBlack, fontSize: 18, minWidth: 28, textAlign: 'center' },
  error: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.danger },
  done: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.deepGreen },
});
