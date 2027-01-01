import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DISPLAY_NAME_MAX } from '@/data/limits';
import {
  isValidEmail,
  type Role,
  roleLabel,
  safeNext,
  sendLoginLink,
  verifyEmailCode,
} from '@/lib/auth';
import { useAuth } from '@/state/auth';
import { colors, fonts, radii, shadow } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { FarmIcon } from '@/ui/farm-icon';
import { IconButton } from '@/ui/icon-button';
import { Squish } from '@/ui/squish';
import { TextField } from '@/ui/text-field';
import { Body, Heading } from '@/ui/text';

const RESEND_SECONDS = 60;
const roles: { id: Role; hint: string; icon: 'basket' | 'tractor' }[] = [
  { id: 'buyer', hint: 'Naručujem sa farmi', icon: 'basket' },
  { id: 'seller', hint: 'Prodajem sa svoje farme', icon: 'tractor' },
];

export default function LoginScreen() {
  const params = useLocalSearchParams<{ mode?: string; next?: string }>();
  const next = safeNext(params.next);
  const { client, user } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(
    params.mode === 'register' ? 'register' : 'login',
  );
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role | undefined>();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  // Signed in (code entered, or the link opened in another tab): go where the user was heading.
  useEffect(() => {
    if (user) router.replace(safeNext(next));
  }, [user, next]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/account'));
  const register = mode === 'register';
  const formError = !isValidEmail(email)
    ? 'Upiši ispravan email.'
    : register && !name.trim()
      ? 'Upiši ime.'
      : register && !role
        ? 'Izaberi ulogu.'
        : null;

  const send = async () => {
    if (!client) return;
    if (formError) return setError(formError);
    setBusy(true);
    setError(null);
    try {
      await sendLoginLink(client, { email, mode, name, role, next });
      setSent(true);
      setCooldown(RESEND_SECONDS);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prijava nije uspjela.');
    } finally {
      setBusy(false);
    }
  };

  const confirmCode = async () => {
    if (!client) return;
    setBusy(true);
    setError(null);
    try {
      await verifyEmailCode(client, email, code);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kod nije ispravan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <IconButton icon="back" label="Nazad" onPress={back} />
          <Heading size={30}>{register ? 'Registracija' : 'Prijava'}</Heading>
        </View>

        {!client ? (
          <Body muted>
            Prijava radi kad je aplikacija povezana sa bazom (Supabase ključevi). Trenutno su
            uključeni probni podaci.
          </Body>
        ) : sent ? (
          <View style={styles.card}>
            <FarmIcon name="basket" size={48} />
            <Heading size={22}>Provjeri email</Heading>
            <Body>
              Poslali smo poruku na <Text style={styles.bold}>{email.trim().toLowerCase()}</Text>.
              Otvori link iz poruke na ovom uređaju, ili upiši kod od 6 cifara.
            </Body>
            <TextField
              label="Kod iz emaila"
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="123456"
            />
            {error && <Text style={styles.error}>{error}</Text>}
            <Button
              label={busy ? 'Provjeravam…' : 'Potvrdi kod'}
              disabled={busy || code.length < 6}
              onPress={confirmCode}
            />
            <Button
              label={cooldown > 0 ? `Pošalji ponovo (${cooldown} s)` : 'Pošalji ponovo'}
              variant="light"
              disabled={busy || cooldown > 0}
              onPress={send}
            />
            <Button
              label="Promijeni email"
              variant="light"
              onPress={() => {
                setSent(false);
                setCode('');
                setError(null);
              }}
            />
          </View>
        ) : (
          <>
            <View style={styles.toggle}>
              {(['login', 'register'] as const).map((m) => (
                <Squish
                  key={m}
                  accessibilityRole="button"
                  accessibilityLabel={m === 'login' ? 'Prijava' : 'Registracija'}
                  accessibilityState={{ selected: mode === m }}
                  onPress={() => {
                    setMode(m);
                    setError(null);
                  }}
                  style={[styles.toggleBtn, mode === m && styles.toggleOn]}
                >
                  <Text style={styles.toggleText}>
                    {m === 'login' ? 'Imam nalog' : 'Novi nalog'}
                  </Text>
                </Squish>
              ))}
            </View>

            {register && (
              <>
                <TextField
                  label="Ime"
                  value={name}
                  onChangeText={setName}
                  autoComplete="name"
                  maxLength={DISPLAY_NAME_MAX}
                  limitHint
                  placeholder="Kako da te zovemo"
                />
                <Text style={styles.label}>Ko si ti? Ovo se kasnije ne može promijeniti.</Text>
                <View style={styles.roles}>
                  {roles.map((r) => {
                    const selected = role === r.id;
                    return (
                      <Squish
                        key={r.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Uloga: ${roleLabel[r.id]}`}
                        accessibilityState={{ selected }}
                        onPress={() => setRole(r.id)}
                        style={[styles.role, selected && styles.roleOn]}
                      >
                        <FarmIcon name={r.icon} size={40} />
                        <Text style={styles.roleTitle}>{roleLabel[r.id]}</Text>
                        <Text style={styles.roleHint}>{r.hint}</Text>
                      </Squish>
                    );
                  })}
                </View>
              </>
            )}

            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              placeholder="ime@primjer.me"
            />
            <Body muted style={styles.small}>
              Bez lozinke: poslaćemo ti link za prijavu na email.
            </Body>
            {error && <Text style={styles.error}>{error}</Text>}
            <Button label={busy ? 'Šaljem…' : 'Pošalji link'} disabled={busy} onPress={send} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 18,
    gap: 12,
    ...shadow.soft,
  },
  bold: { fontFamily: fonts.bodyBlack },
  toggle: {
    flexDirection: 'row',
    backgroundColor: colors.photo,
    borderRadius: radii.pill,
    padding: 4,
  },
  toggleBtn: {
    flex: 1,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleOn: { backgroundColor: colors.white, ...shadow.soft },
  toggleText: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.ink },
  label: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
  roles: { flexDirection: 'row', gap: 12 },
  role: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radii.card,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: 14,
    alignItems: 'center',
    gap: 4,
    ...shadow.soft,
  },
  roleOn: { borderColor: colors.deepGreen, backgroundColor: colors.mint },
  roleTitle: { fontFamily: fonts.heading, fontSize: 18, color: colors.ink },
  roleHint: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: 'center' },
  small: { fontSize: 13 },
  error: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.danger },
});
