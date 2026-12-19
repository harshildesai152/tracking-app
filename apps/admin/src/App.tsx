import { MaterialIcons } from '@expo/vector-icons';
import { radii, spacing } from '@tracking/ui-tokens';
import * as Clipboard from 'expo-clipboard';
import { StatusBar } from 'expo-status-bar';
import * as FirebaseAuth from 'firebase/auth';
import { onValue, ref, serverTimestamp, set, update } from 'firebase/database';
import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useColorScheme,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BUILD, authError, fb, firebaseReady } from './firebase';
import { adminSignIn, adminSendWait } from './limits';
import { passwordProblem, SEND_RULES } from '@tracking/core';
import { useColors } from './theme';
import { checkAdminUpdate, installAdminUpdate, type AdminUpdate } from './update';

type IconName = ComponentProps<typeof MaterialIcons>['name'];
type Status = 'pending' | 'approved' | 'blocked';

interface UserRow {
  uid: string;
  email: string;
  name: string;
  status: Status;
  verified: boolean;
  createdAt: number;
  lastSeen: number;
  build: number;
}

export default function App() {
  const dark = useColorScheme() === 'dark';
  return (
    <SafeAreaProvider>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Root />
    </SafeAreaProvider>
  );
}

/* ------------------------------------------------------------------ */
/* Who is signed in                                                   */
/* ------------------------------------------------------------------ */

function Root() {
  const c = useColors();
  const [user, setUser] = useState<FirebaseAuth.User | null | undefined>(undefined);
  const [admin, setAdmin] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    if (!firebaseReady) return;
    const { auth } = fb();
    return FirebaseAuth.onAuthStateChanged(auth, (u) => setUser(u && !u.isAnonymous ? u : null));
  }, []);

  useEffect(() => {
    if (!user) {
      setAdmin(undefined);
      return;
    }
    setAdmin(undefined);
    const { db } = fb();
    return onValue(
      ref(db, `admins/${user.uid}`),
      (s) => setAdmin(s.val() === true),
      () => setAdmin(false),
    );
  }, [user]);

  let body: ReactNode;
  if (!firebaseReady) {
    body = (
      <Centered>
        <Header />
        <Note tone="error" icon="error-outline">
          This build has no Firebase settings, so it cannot reach the database.
        </Note>
      </Centered>
    );
  } else if (user === undefined || (user && admin === undefined)) {
    body = (
      <View style={[st.fill, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  } else if (!user) {
    body = <SignIn />;
  } else if (!admin) {
    body = <NotAdmin user={user} />;
  } else {
    body = <Dashboard user={user} />;
  }
  return <View style={[st.fill, { backgroundColor: c.surface }]}>{body}</View>;
}

/* ------------------------------------------------------------------ */
/* Small parts                                                        */
/* ------------------------------------------------------------------ */

type Tone = 'normal' | 'muted' | 'primary' | 'error';

function Txt({ children, size = 15, weight = '400', tone = 'normal', style, lines }: { children: ReactNode; size?: number; weight?: TextStyle['fontWeight']; tone?: Tone; style?: StyleProp<TextStyle>; lines?: number }) {
  const c = useColors();
  const color = tone === 'muted' ? c.onSurfaceVariant : tone === 'primary' ? c.primary : tone === 'error' ? c.error : c.onSurface;
  return (
    <Text numberOfLines={lines} style={[{ color, fontSize: size, lineHeight: Math.round(size * 1.35), fontWeight: weight }, style]}>
      {children}
    </Text>
  );
}

function Btn({ label, onPress, kind = 'primary', icon, disabled, busy, style }: { label: string; onPress: () => void; kind?: 'primary' | 'outline' | 'ghost' | 'danger'; icon?: IconName; disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const bg = kind === 'primary' ? c.primary : kind === 'danger' ? c.error : 'transparent';
  const fg = kind === 'primary' ? c.onPrimary : kind === 'danger' ? c.onError : kind === 'ghost' ? c.primary : c.onSurface;
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        st.btn,
        { backgroundColor: bg, borderColor: kind === 'outline' ? c.outline : 'transparent', opacity: off ? 0.45 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} size="small" /> : icon ? <MaterialIcons name={icon} size={18} color={fg} /> : null}
      <Txt weight="600" style={{ color: fg }}>
        {label}
      </Txt>
    </Pressable>
  );
}

function Input({ label, ...props }: ComponentProps<typeof TextInput> & { label: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Txt size={13} weight="600" tone="muted">
        {label}
      </Txt>
      <TextInput
        placeholderTextColor={c.outline}
        accessibilityLabel={label}
        {...props}
        style={[st.input, { color: c.onSurface, backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}
      />
    </View>
  );
}

function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[st.card, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }, style]}>{children}</View>;
}

function Note({ children, tone = 'info', icon }: { children: ReactNode; tone?: 'info' | 'error' | 'warning'; icon: IconName }) {
  const c = useColors();
  const bg = tone === 'error' ? c.errorContainer : tone === 'warning' ? c.secondaryContainer : c.surfaceContainerHigh;
  const fg = tone === 'error' ? c.onErrorContainer : tone === 'warning' ? c.onSecondaryContainer : c.onSurface;
  return (
    <View style={[st.note, { backgroundColor: bg }]}>
      <MaterialIcons name={icon} size={20} color={fg} />
      <Txt style={{ color: fg, flex: 1 }}>{children}</Txt>
    </View>
  );
}

function Header({ right }: { right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <Image source={require('../assets/logo.png')} style={{ width: 44, height: 44 }} accessibilityIgnoresInvertColors />
      <View style={{ flex: 1 }}>
        <Txt size={20} weight="800">
          Tracking Admin
        </Txt>
        <Txt size={13} tone="muted">{`Build ${BUILD}`}</Txt>
      </View>
      {right}
    </View>
  );
}

function Centered({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={st.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.xl, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/* ------------------------------------------------------------------ */
/* Sign in                                                            */
/* ------------------------------------------------------------------ */

function SignIn() {
  const [mode, setMode] = useState<'signin' | 'create' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const okEmail = /^\S+@\S+\.\S+$/.test(email.trim());
  const go = (m: typeof mode) => {
    setMode(m);
    setError(null);
    setNotice(null);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(authError(e));
    } finally {
      setBusy(false);
    }
  };
  const { auth } = fb();
  const clean = email.trim().toLowerCase();
  return (
    <Centered>
      <Header />
      <View style={{ gap: spacing.xs }}>
        <Txt size={22} weight="700">
          {mode === 'create' ? 'Create your admin account' : mode === 'forgot' ? 'Forgot your password?' : 'Sign in'}
        </Txt>
        <Txt tone="muted">
          {mode === 'create'
            ? 'Then add your account to the admins list in Firebase. The next screen shows how.'
            : mode === 'forgot'
              ? 'We will send a link to set a new password.'
              : 'Use the email account that is on the admins list.'}
        </Txt>
      </View>
      <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      {mode !== 'forgot' ? <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={mode === 'create' ? 'new-password' : 'current-password'} /> : null}
      {error ? (
        <Note tone="error" icon="error-outline">
          {error}
        </Note>
      ) : null}
      {notice ? <Note icon="mail-outline">{notice}</Note> : null}
      {mode === 'signin' ? (
        <>
          <Btn label="Sign in" icon="login" busy={busy} disabled={!okEmail || !password} onPress={() => void run(() => adminSignIn(auth, clean, password))} />
          <Btn label="Forgot password?" kind="ghost" onPress={() => go('forgot')} />
          <Btn label="Create an admin account" kind="outline" icon="person-add" onPress={() => go('create')} />
        </>
      ) : mode === 'create' ? (
        <>
          <Btn
            label="Create account"
            icon="person-add"
            busy={busy}
            disabled={!okEmail || !!passwordProblem(password)}
            onPress={() =>
              void run(async () => {
                adminSendWait('signup', SEND_RULES.signup);
                const u = (await FirebaseAuth.createUserWithEmailAndPassword(auth, clean, password)).user;
                await FirebaseAuth.sendEmailVerification(u).catch(() => {});
              })
            }
          />
          <Btn label="I already have an account" kind="ghost" onPress={() => go('signin')} />
        </>
      ) : (
        <>
          <Btn
            label="Send the link"
            icon="mail-outline"
            busy={busy}
            disabled={!okEmail}
            onPress={() =>
              void run(async () => {
                adminSendWait('reset', SEND_RULES.reset);
                try {
                  await FirebaseAuth.sendPasswordResetEmail(auth, clean);
                } catch (e) {
                  // The same answer whether or not the email has an account.
                  if (!String((e as { code?: string })?.code ?? '').includes('user-not-found')) throw e;
                }
                setNotice('If there is an account for that email, a link is on its way.');
              })
            }
          />
          <Btn label="Back to sign in" kind="ghost" onPress={() => go('signin')} />
        </>
      )}
    </Centered>
  );
}

/* ------------------------------------------------------------------ */
/* Signed in, but not on the admins list                              */
/* ------------------------------------------------------------------ */

function NotAdmin({ user }: { user: FirebaseAuth.User }) {
  const c = useColors();
  const [copied, setCopied] = useState(false);
  return (
    <Centered>
      <Header />
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <View style={[st.badge, { backgroundColor: c.secondaryContainer }]}>
          <MaterialIcons name="admin-panel-settings" size={30} color={c.onSecondaryContainer} />
        </View>
        <Txt size={20} weight="700" style={{ textAlign: 'center' }}>
          This account is not an admin yet
        </Txt>
        <Txt tone="muted" style={{ textAlign: 'center' }}>
          {user.email ?? ''}
        </Txt>
      </View>
      <Card style={{ gap: spacing.sm }}>
        <Txt weight="600">Make it an admin, once:</Txt>
        <Txt tone="muted">1. Open the Firebase console, Realtime Database, Data.</Txt>
        <Txt tone="muted">2. Next to the top of the database, tap the plus. Name it admins.</Txt>
        <Txt tone="muted">3. Inside admins, add your user id below with the value true.</Txt>
        <View style={[st.uid, { backgroundColor: c.surfaceContainerHigh }]}>
          <Txt size={14} weight="600" style={{ flex: 1, fontFamily: Platform.OS === 'android' ? 'monospace' : 'Menlo' }} lines={1}>
            {user.uid}
          </Txt>
          <Btn
            label={copied ? 'Copied' : 'Copy'}
            kind="ghost"
            icon={copied ? 'check' : 'content-copy'}
            onPress={() => {
              void Clipboard.setStringAsync(user.uid);
              setCopied(true);
            }}
            style={{ paddingHorizontal: spacing.sm }}
          />
        </View>
        <Txt size={13} tone="muted">
          This screen opens the admin tools by itself once you are on the list.
        </Txt>
      </Card>
      <Btn label="Sign out" kind="outline" icon="logout" onPress={() => void FirebaseAuth.signOut(fb().auth)} />
    </Centered>
  );
}

/* ------------------------------------------------------------------ */
/* The admin tools                                                    */
/* ------------------------------------------------------------------ */

const TABS: Array<{ key: Status; label: string }> = [
  { key: 'pending', label: 'Waiting' },
  { key: 'approved', label: 'Approved' },
  { key: 'blocked', label: 'Blocked' },
];

function readUsers(v: unknown): UserRow[] {
  if (!v || typeof v !== 'object') return [];
  const out: UserRow[] = [];
  for (const [uid, raw] of Object.entries(v as Record<string, Record<string, unknown>>)) {
    if (!raw || typeof raw !== 'object') continue;
    const status = raw.status === 'approved' || raw.status === 'blocked' ? raw.status : 'pending';
    out.push({
      uid,
      email: typeof raw.email === 'string' ? raw.email : '',
      name: typeof raw.name === 'string' ? raw.name : '',
      status,
      verified: raw.verified === true,
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
      lastSeen: typeof raw.lastSeen === 'number' ? raw.lastSeen : 0,
      build: typeof raw.build === 'number' ? raw.build : 0,
    });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

function ago(t: number): string {
  if (!t) return 'never';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function day(t: number): string {
  if (!t) return 'unknown';
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function Dashboard({ user }: { user: FirebaseAuth.User }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [loginRequired, setLoginRequired] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Status>('pending');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [upd, setUpd] = useState<AdminUpdate | null>(null);
  // In-app update (build 82): null when idle, 0 to 1 while downloading.
  const [updProgress, setUpdProgress] = useState<number | null>(null);
  const [updError, setUpdError] = useState<string | null>(null);
  const startUpdate = async (u: AdminUpdate) => {
    if (updProgress !== null) return;
    setUpdError(null);
    setUpdProgress(0);
    try {
      await installAdminUpdate(u, setUpdProgress);
    } catch (e) {
      setUpdError((e as Error).message || 'The update could not be downloaded.');
    } finally {
      setUpdProgress(null);
    }
  };

  useEffect(() => {
    const { db } = fb();
    const a = onValue(
      ref(db, 'users'),
      (s) => setUsers(readUsers(s.val())),
      (e) => setError(authError(e)),
    );
    const b = onValue(
      ref(db, 'config/loginRequired'),
      (s) => setLoginRequired(s.val() === true),
      () => setLoginRequired(false),
    );
    void checkAdminUpdate().then(setUpd);
    return () => {
      a();
      b();
    };
  }, []);

  const counts = useMemo(() => {
    const n: Record<Status, number> = { pending: 0, approved: 0, blocked: 0 };
    for (const u of users ?? []) n[u.status] += 1;
    return n;
  }, [users]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (users ?? []).filter((u) => u.status === tab && (!q || u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)));
  }, [users, tab, query]);

  const setStatus = async (u: UserRow, status: Status) => {
    setBusyUid(u.uid);
    setError(null);
    try {
      await update(ref(fb().db, `users/${u.uid}`), { status, decidedAt: serverTimestamp() });
    } catch (e) {
      setError(authError(e));
    } finally {
      setBusyUid(null);
    }
  };
  const block = (u: UserRow) =>
    Alert.alert('Block this account?', `${u.email} will be locked out of Tracking App and its group rides.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => void setStatus(u, 'blocked') },
    ]);
  const toggleLogin = (on: boolean) => {
    const save = () => void set(ref(fb().db, 'config/loginRequired'), on).catch((e) => setError(authError(e)));
    if (!on) {
      Alert.alert('Turn off required login?', 'Anyone with Tracking App can use it again without an account.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Turn off', onPress: save },
      ]);
      return;
    }
    Alert.alert(
      'Require approved accounts?',
      `Tracking App will only open for approved accounts with a confirmed email. ${counts.approved} approved so far. Phones on build 65 or older keep working, but their group rides stop until they update and sign in.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Turn on', onPress: save },
      ],
    );
  };

  const top = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <Header
        right={
          <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => void FirebaseAuth.signOut(fb().auth)} style={st.iconBtn}>
            <MaterialIcons name="logout" size={22} color={c.onSurfaceVariant} />
          </Pressable>
        }
      />
      <Txt size={13} tone="muted">{`Signed in as ${user.email ?? ''}`}</Txt>
      {upd ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: c.primaryContainer, borderColor: c.primaryContainer }}>
          <MaterialIcons name="system-update" size={22} color={c.onPrimaryContainer} />
          <View style={{ flex: 1 }}>
            <Txt style={{ color: c.onPrimaryContainer }} weight="600">{`Admin build ${upd.build} is out`}</Txt>
            {updProgress !== null ? (
              <Txt size={13} style={{ color: c.onPrimaryContainer }}>{`Downloading, ${Math.round(updProgress * 100)}%`}</Txt>
            ) : updError ? (
              <Txt size={13} style={{ color: c.onPrimaryContainer }}>{updError}</Txt>
            ) : null}
          </View>
          <Btn
            label={updError ? 'Try again' : 'Update'}
            kind="outline"
            busy={updProgress !== null}
            disabled={updProgress !== null}
            onPress={() => void startUpdate(upd)}
            style={{ borderColor: c.onPrimaryContainer, paddingVertical: 6 }}
          />
        </Card>
      ) : null}
      {upd && updError ? (
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(upd.url)}>
          <Txt size={13} tone="muted">Or download it in the browser instead</Txt>
        </Pressable>
      ) : null}
      <Card style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <MaterialIcons name="lock" size={22} color={loginRequired ? c.primary : c.onSurfaceVariant} />
          <View style={{ flex: 1 }}>
            <Txt weight="700">Require approved accounts</Txt>
            <Txt size={13} tone="muted">
              {loginRequired === null ? 'Reading…' : loginRequired ? 'On. Only approved accounts with a confirmed email can open Tracking App.' : 'Off. Anyone with Tracking App can use it, as before.'}
            </Txt>
          </View>
          <Switch
            value={loginRequired === true}
            disabled={loginRequired === null}
            onValueChange={toggleLogin}
            trackColor={{ true: c.primary, false: c.surfaceContainerHighest }}
            thumbColor={c.surfaceContainerLowest}
            accessibilityLabel="Require approved accounts"
          />
        </View>
      </Card>
      <View style={[st.tabs, { backgroundColor: c.surfaceContainer }]}>
        {TABS.map((t) => {
          const on = t.key === tab;
          return (
            <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(t.key)} style={[st.tab, on && { backgroundColor: c.surfaceContainerLowest }]}>
              <Txt weight={on ? '700' : '500'} tone={on ? 'normal' : 'muted'}>
                {t.label}
              </Txt>
              <View style={[st.count, { backgroundColor: t.key === 'pending' && counts.pending ? c.secondary : c.surfaceContainerHighest }]}>
                <Txt size={12} weight="700" style={{ color: t.key === 'pending' && counts.pending ? c.onSecondary : c.onSurfaceVariant }}>
                  {String(counts[t.key])}
                </Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search by name or email"
        placeholderTextColor={c.outline}
        autoCapitalize="none"
        style={[st.input, { color: c.onSurface, backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}
        accessibilityLabel="Search by name or email"
      />
      {error ? (
        <Note tone="error" icon="error-outline">
          {error}
        </Note>
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={shown}
      keyExtractor={(u) => u.uid}
      ListHeaderComponent={top}
      contentContainerStyle={{ padding: spacing.lg, paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.xl, gap: spacing.sm }}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={
        users === null ? (
          <ActivityIndicator color={c.primary} style={{ marginTop: spacing.xl }} />
        ) : (
          <View style={{ alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xl }}>
            <MaterialIcons name={tab === 'pending' ? 'inbox' : tab === 'approved' ? 'how-to-reg' : 'block'} size={36} color={c.outline} />
            <Txt tone="muted">{query ? 'No one matches that search.' : tab === 'pending' ? 'No one is waiting.' : tab === 'approved' ? 'No approved accounts yet.' : 'No blocked accounts.'}</Txt>
          </View>
        )
      }
      renderItem={({ item: u }) => (
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={[st.avatar, { backgroundColor: c.tertiaryContainer }]}>
              <Txt weight="700" style={{ color: c.onTertiaryContainer }}>
                {(u.name || u.email || '?').slice(0, 1).toUpperCase()}
              </Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt weight="700" lines={1}>
                {u.name || 'No name'}
              </Txt>
              <Txt size={13} tone="muted" lines={1}>
                {u.email}
              </Txt>
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            <Tag icon={u.verified ? 'verified' : 'mark-email-unread'} label={u.verified ? 'Email confirmed' : 'Email not confirmed'} warn={!u.verified} />
            <Tag icon="event" label={`Joined ${day(u.createdAt)}`} />
            <Tag icon="schedule" label={`Seen ${ago(u.lastSeen)}${u.build ? ` • build ${u.build}` : ''}`} />
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {u.status !== 'approved' ? <Btn label={u.status === 'blocked' ? 'Unblock' : 'Approve'} icon="check" busy={busyUid === u.uid} onPress={() => void setStatus(u, 'approved')} style={{ flex: 1 }} /> : null}
            {u.status !== 'blocked' ? <Btn label="Block" kind="outline" icon="block" disabled={busyUid === u.uid} onPress={() => block(u)} style={{ flex: 1 }} /> : null}
          </View>
          {u.status === 'pending' && !u.verified ? (
            <Txt size={13} tone="muted">
              They can open the app once they confirm their email too.
            </Txt>
          ) : null}
        </Card>
      )}
    />
  );
}

function Tag({ icon, label, warn }: { icon: IconName; label: string; warn?: boolean }) {
  const c = useColors();
  return (
    <View style={[st.tag, { backgroundColor: warn ? c.secondaryContainer : c.surfaceContainerHigh }]}>
      <MaterialIcons name={icon} size={14} color={warn ? c.onSecondaryContainer : c.onSurfaceVariant} />
      <Txt size={12} weight="500" style={{ color: warn ? c.onSecondaryContainer : c.onSurfaceVariant }}>
        {label}
      </Txt>
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  btn: { minHeight: 48, borderRadius: radii.full, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingHorizontal: spacing.lg },
  input: { minHeight: 48, borderRadius: radii.md, borderWidth: 1, paddingHorizontal: spacing.md, fontSize: 16 },
  card: { borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md },
  note: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', borderRadius: radii.md, padding: spacing.md },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  uid: { flexDirection: 'row', alignItems: 'center', borderRadius: radii.md, paddingLeft: spacing.md },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  tabs: { flexDirection: 'row', borderRadius: radii.full, padding: 4 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, borderRadius: radii.full },
  count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4 },
});
