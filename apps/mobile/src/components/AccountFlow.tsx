import { spacing } from '@tracking/ui-tokens';
import { useEffect, useState } from 'react';
import { AppState, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { passwordProblem } from '@tracking/core';
import { account, gateNeeded, gateStep, type AccountSnapshot } from '../lib/account';
import { useAccount } from '../state/useAccount';
import { useApp } from '../state/app';
import { Button, Card, Field, Icon, Notice, T, type IconName } from './ui';

type Form = 'signin' | 'signup' | 'forgot';

/** Sign in, create an account, forgot password, confirm email, waiting and blocked. */
export function AccountFlow({ inSettings = false }: { inSettings?: boolean }) {
  const a = useAccount();
  const step = gateStep(a);
  if (step === 'check') return <Check a={a} />;
  if (step === 'signin') return <SignInForms a={a} inSettings={inSettings} />;
  if (step === 'verify') return <Verify a={a} />;
  if (step === 'waiting') return <Waiting a={a} />;
  if (step === 'blocked') return <Blocked a={a} />;
  return <SignedIn a={a} />;
}

/** Covers the whole app while the admin requires a login and this phone is not let in yet. */
export function AccountGate() {
  const a = useAccount();
  const { colors: c } = useApp();
  const insets = useSafeAreaInsets();
  if (!gateNeeded(a)) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.surface, zIndex: 100, elevation: 100 }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', gap: spacing.sm }}>
            <Image source={require('../../assets/logo.png')} style={{ width: 72, height: 72 }} accessibilityIgnoresInvertColors />
            <T v="headlineMd">Tracking App</T>
          </View>
          <AccountFlow />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Messages({ a }: { a: AccountSnapshot }) {
  return (
    <>
      {a.error ? (
        <Notice tone="error" icon="error-outline">
          {a.error}
        </Notice>
      ) : null}
      {a.notice ? <Notice icon="mail-outline">{a.notice}</Notice> : null}
    </>
  );
}

function SignInForms({ a, inSettings }: { a: AccountSnapshot; inSettings: boolean }) {
  const { settings } = useApp();
  const [form, setForm] = useState<Form>('signin');
  const [name, setName] = useState(settings.profileName ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const go = (f: Form) => {
    account.clearMessages();
    setForm(f);
  };
  const okEmail = /^\S+@\S+\.\S+$/.test(email.trim());
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <T v="titleLg">{form === 'signup' ? 'Create your account' : form === 'forgot' ? 'Forgot your password?' : 'Sign in'}</T>
        <T v="bodyMd" tone="muted">
          {form === 'signup'
            ? 'After you confirm your email, the admin approves your account. Your activities stay on this phone.'
            : form === 'forgot'
              ? 'Enter your email and we will send a link to set a new password.'
              : inSettings
                ? 'Sign in with your email account.'
                : 'This app now needs an approved account. Your activities stay on this phone.'}
        </T>
      </View>
      {form === 'signup' ? <Field label="Your name" value={name} onChangeText={setName} maxLength={40} autoCapitalize="words" textContentType="name" /> : null}
      <Field label="Email" value={email} onChangeText={setEmail} maxLength={120} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
      {form !== 'forgot' ? (
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          maxLength={128}
          secureTextEntry
          autoCapitalize="none"
          textContentType={form === 'signup' ? 'newPassword' : 'password'}
          autoComplete={form === 'signup' ? 'new-password' : 'current-password'}
        />
      ) : null}
      {form === 'signup' ? (
        <T v="bodySm" tone="muted">
          At least 8 characters, with a letter and a number.
        </T>
      ) : null}
      <Messages a={a} />
      {form === 'signin' ? (
        <>
          <Button label="Sign in" icon="login" loading={a.busy} disabled={!okEmail || !password || a.busy} onPress={() => void account.signIn(email, password)} />
          <Button label="Forgot password?" kind="ghost" onPress={() => go('forgot')} />
          <View style={st.divider} />
          <Button label="Create an account" kind="outline" icon="person-add" onPress={() => go('signup')} />
        </>
      ) : form === 'signup' ? (
        <>
          <Button label="Create account" icon="person-add" loading={a.busy} disabled={!okEmail || !!passwordProblem(password) || !name.trim() || a.busy} onPress={() => void account.signUp(name, email, password)} />
          <Button label="I already have an account" kind="ghost" onPress={() => go('signin')} />
        </>
      ) : (
        <>
          <Button label="Send the link" icon="mail-outline" loading={a.busy} disabled={!okEmail || a.busy} onPress={() => void account.resetPassword(email)} />
          <Button label="Back to sign in" kind="ghost" onPress={() => go('signin')} />
        </>
      )}
    </View>
  );
}

function StatusHeader({ icon, title, body, tone }: { icon: IconName; title: string; body: string; tone: 'primary' | 'secondary' | 'error' }) {
  const { colors: c } = useApp();
  const bg = tone === 'error' ? c.errorContainer : tone === 'secondary' ? c.secondaryContainer : c.primaryContainer;
  const fg = tone === 'error' ? c.onErrorContainer : tone === 'secondary' ? c.onSecondaryContainer : c.onPrimaryContainer;
  return (
    <View style={{ alignItems: 'center', gap: spacing.sm }}>
      <View style={[st.badge, { backgroundColor: bg }]}>
        <Icon name={icon} size={30} color={fg} />
      </View>
      <T v="titleLg" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T v="bodyMd" tone="muted" style={{ textAlign: 'center' }}>
        {body}
      </T>
    </View>
  );
}

function Check({ a }: { a: AccountSnapshot }) {
  // Tries again by itself while this screen is open, so it opens as soon as there is a signal.
  useEffect(() => {
    void account.refresh();
    const t = setInterval(() => void account.refresh(), 15_000);
    return () => clearInterval(t);
  }, []);
  return (
    <View style={{ gap: spacing.md }}>
      <StatusHeader
        icon="wifi"
        tone="primary"
        title="Connect to the internet"
        body={
          a.known
            ? 'The app checks your account with the server at least every 14 days. Turn on mobile data or Wi-Fi, and it opens as soon as the check is done.'
            : 'The app checks once whether an account is needed. Turn on mobile data or Wi-Fi, and it opens as soon as the check is done.'
        }
      />
      <Messages a={a} />
      <Button label="Try again" icon="refresh" onPress={() => void account.refresh()} />
      {a.email ? <Button label="Sign out" kind="ghost" onPress={() => void account.signOut()} /> : null}
    </View>
  );
}

function Verify({ a }: { a: AccountSnapshot }) {
  // Build 99: checks by itself every 5 seconds and when you come back to the app, so there is no need to keep tapping.
  useEffect(() => {
    const t = setInterval(() => void account.pollVerified(), 5_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void account.pollVerified());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, []);
  return (
    <View style={{ gap: spacing.md }}>
      <StatusHeader
        icon="mark-email-unread"
        tone="primary"
        title="Confirm your email"
        body={`We sent a link to ${a.email}. Open it on this phone or any other device. This screen moves on by itself once it's done, which can take a minute.`}
      />
      <Messages a={a} />
      <T v="bodySm" tone="muted" style={{ textAlign: 'center' }}>
        Checking for your confirmation…
      </T>
      <Button label="I've confirmed my email" icon="check" loading={a.busy} disabled={a.busy} onPress={() => void account.checkVerified()} />
      <Button label="Send the link again" kind="outline" icon="refresh" disabled={a.busy} onPress={() => void account.resendLink()} />
      <Button label="Use another account" kind="ghost" onPress={() => void account.signOut()} />
    </View>
  );
}

function Waiting({ a }: { a: AccountSnapshot }) {
  useEffect(() => account.watchStatus(), []);
  return (
    <View style={{ gap: spacing.md }}>
      <StatusHeader icon="hourglass-top" tone="secondary" title="Waiting for approval" body="Your email is confirmed. The admin needs to approve your account. This screen opens the app as soon as they do." />
      <Card>
        <Row icon="mail-outline" label="Account" value={a.email ?? ''} />
      </Card>
      <Messages a={a} />
      <Button label="Check again" kind="outline" icon="refresh" disabled={a.busy} onPress={() => void account.refresh()} />
      <Button label="Sign out" kind="ghost" onPress={() => void account.signOut()} />
    </View>
  );
}

function Blocked({ a }: { a: AccountSnapshot }) {
  return (
    <View style={{ gap: spacing.md }}>
      <StatusHeader icon="block" tone="error" title="Account not approved" body="The admin has not let this account use the app. If you think this is a mistake, contact them." />
      <Card>
        <Row icon="mail-outline" label="Account" value={a.email ?? ''} />
      </Card>
      <Messages a={a} />
      <Button label="Sign out" kind="outline" icon="logout" onPress={() => void account.signOut()} />
    </View>
  );
}

function SignedIn({ a }: { a: AccountSnapshot }) {
  const status = a.admin ? 'Admin' : a.status === 'approved' ? 'Approved' : 'Waiting for approval';
  return (
    <View style={{ gap: spacing.md }}>
      <Card>
        <Row icon="mail-outline" label="Account" value={a.email ?? ''} />
        <Row icon={a.verified ? 'verified' : 'mark-email-unread'} label="Email" value={a.verified ? 'Confirmed' : 'Not confirmed yet'} />
        <Row icon="how-to-reg" label="Status" value={status} />
      </Card>
      <Messages a={a} />
      <Button label="Sign out" kind="outline" icon="logout" loading={a.busy} onPress={() => void account.signOut()} />
      {a.loginRequired ? (
        <T v="bodySm" tone="muted">
          This app needs an approved account, so signing out closes the app until you sign in again. Your activities stay on this phone.
        </T>
      ) : null}
    </View>
  );
}

function Row({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const { colors: c } = useApp();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs }}>
      <Icon name={icon} size={20} color={c.onSurfaceVariant} />
      <T v="bodyMd" tone="muted" style={{ width: 72 }}>
        {label}
      </T>
      <T v="labelLg" style={{ flex: 1 }} numberOfLines={1}>
        {value}
      </T>
    </View>
  );
}

const st = StyleSheet.create({
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(127,127,127,0.35)', marginVertical: spacing.xs },
});
