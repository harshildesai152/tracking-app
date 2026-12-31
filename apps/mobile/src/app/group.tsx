import { GROUP_MAX_MEMBERS, cleanRiderName, formatGroupCode, normalizeGroupCode, riderColor } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, TextInput, View } from 'react-native';
import { InfoTip } from '../components/InfoTip';
import { GroupAlertNotice } from '../components/GroupAlertNotice';
import { NearbyCard } from '../components/NearbyCard';
import { useGroupLowBattery } from '../state/useGroupBattery';
import { useGroupHidden } from '../state/useGroupHidden';
import { Screen } from '../components/Screen';
import { Button, Card, Empty, Field, Icon, IconButton, Notice, Pill, Segmented, T, ToggleRow, HeroCard, typeStyle, useHeroInk } from '../components/ui';
import { groupErrorText, groupRide } from '../lib/groupRide';
import { timelineShare, type GroupInvite } from '../lib/timelineShare';
import { GROUP_PUSH_TEXT, sendGroupPush } from '../lib/groupPush';
import { useApp, useColors } from '../state/app';
import { useGroupRiders } from '../state/useGroupMap';
import { useFormat } from '../lib/format';
import { useSession } from '../state/useSession';
import { useGroupRide } from '../state/useGroupRide';
import { animateNext } from '../components/motion';

const GONE_TEXT = {
  ended: 'The leader ended the group ride, and its positions were deleted.',
  removed: 'The leader removed you from the group.',
  expired: 'This group ride has ended, and its positions were deleted.',
} as const;

/** True when the page is the Group tab in the bottom bar, so it has no back button. */
const InTab = createContext(false);

export function GroupTabScreen() {
  return (
    <InTab.Provider value>
      <GroupScreen />
    </InTab.Provider>
  );
}

export default function GroupScreen() {
  const g = useGroupRide();
  const { settings } = useApp();
  const params = useLocalSearchParams<{ code?: string }>();
  const inTab = useContext(InTab);

  if (!groupRide.available) {
    return (
      <Screen title="Group ride" back={!inTab}>
        <Empty icon="groups" title="Not set up yet" body="Group rides are not switched on in this version of the app." />
      </Screen>
    );
  }
  if (!settings.groupConsentAt) return <Consent />;
  if (!g.active) return <StartOrJoin initialCode={typeof params.code === 'string' ? params.code : ''} />;
  return <InGroup />;
}

function Consent() {
  const inTab = useContext(InTab);
  const { setSetting, colors: c } = useApp();
  const rows: Array<{ icon: 'share-location' | 'cloud' | 'bluetooth' | 'delete-outline' | 'no-accounts'; text: string }> = [
    { icon: 'share-location', text: 'While you record, your position and trail go to the people in your group every few seconds.' },
    { icon: 'cloud', text: 'Over mobile internet they pass through Google Firebase, so riders far apart still see each other.' },
    { icon: 'bluetooth', text: 'Without internet, phones close to each other can pass positions directly.' },
    { icon: 'delete-outline', text: 'Sharing stops when you stop recording or leave. A group lasts until the leader ends it or everyone leaves; then its positions are deleted.' },
    { icon: 'no-accounts', text: 'No account, email or phone number is needed.' },
  ];
  return (
    <Screen
      back={!inTab}
      title="Group ride"
      footer={
        <View style={{ gap: spacing.sm }}>
          <Button label="I agree, continue" icon="check" onPress={() => void setSetting('groupConsentAt', Date.now())} />
          <Button label="Not now" kind="ghost" onPress={() => (inTab ? router.navigate('/') : router.back())} />
        </View>
      }
    >
      <View style={{ gap: spacing.xs }}>
        <T v="headlineMd">Ride together</T>
        <T tone="muted">See each other live on the map, near or far.</T>
      </View>
      <Card style={{ gap: spacing.md }}>
        {rows.map((r) => (
          <View key={r.icon} style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' }}>
            <View style={[st.bubble, { backgroundColor: c.primaryContainer }]}>
              <Icon name={r.icon} size={20} color={c.onPrimaryContainer} />
            </View>
            <T style={{ flex: 1 }}>{r.text}</T>
          </View>
        ))}
      </Card>
      <T v="bodySm" tone="muted">
        You can take this back at any time in Settings, Visibility and privacy.
      </T>
    </Screen>
  );
}

function StartOrJoin({ initialCode }: { initialCode: string }) {
  const inTab = useContext(InTab);
  const { settings, setSetting } = useApp();
  const g = useGroupRide();
  const [name, setName] = useState(settings.groupName || settings.profileName || '');
  const [code, setCode] = useState(initialCode);
  const [watchOnly, setWatchOnly] = useState(false);
  const [busy, setBusy] = useState<'start' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Build 103: the code form only opens when asked for, since most invites now come straight in the app.
  const [showCode, setShowCode] = useState(!!initialCode);
  const valid = normalizeGroupCode(code) !== null;

  const saveName = () => {
    const n = cleanRiderName(name, '');
    if (n !== settings.groupName) void setSetting('groupName', n);
    return cleanRiderName(name);
  };

  const start = async () => {
    setBusy('start');
    setError(null);
    try {
      await groupRide.start(saveName());
    } catch (e) {
      setError(groupErrorText(e));
    } finally {
      setBusy(null);
    }
  };
  const join = async () => {
    setBusy('join');
    setError(null);
    try {
      await groupRide.join(code, saveName(), watchOnly ? 'viewer' : 'rider');
    } catch (e) {
      setError(groupErrorText(e));
    } finally {
      setBusy(null);
    }
  };

  const share = useSyncExternalStore(timelineShare.subscribe, () => timelineShare.snapshot);
  // Build 94: make sure invites are being listened for whenever this page opens.
  useEffect(() => timelineShare.sync(), []);
  // Build 91: join straight from a friend's invite, no code to copy.
  const joinInvite = async (i: GroupInvite) => {
    setCode(i.code);
    setBusy('join');
    setError(null);
    try {
      await groupRide.join(i.code, saveName(), 'rider');
      void timelineShare.dismissGroupInvite(i);
    } catch (e) {
      setError(groupErrorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      back={!inTab}
      title="Group ride"
      right={
        <InfoTip title="How group rides work">
          {`One person starts a group and shares its code. Up to ${GROUP_MAX_MEMBERS} people join with the code. Everyone who records sees the others on the map. A group stays until the leader ends it.`}
        </InfoTip>
      }
    >
      {g.gone ? <Notice>{GONE_TEXT[g.gone]}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {share.groupInvites.map((i) => (
        <Card key={i.from} style={{ gap: spacing.md }}>
          <T v="titleMd">{`${i.name} invited you to a group ride`}</T>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button label="Accept" icon="check" style={{ flex: 1 }} loading={busy === 'join'} disabled={busy !== null} onPress={() => void joinInvite(i)} />
            <Button label="Dismiss" kind="outline" style={{ flex: 1 }} disabled={busy !== null} onPress={() => void timelineShare.dismissGroupInvite(i)} />
          </View>
        </Card>
      ))}
      {share.invites.map((i) => (
        <Card key={i.from} style={{ gap: spacing.md }}>
          <T v="titleMd">{`${i.name} wants to ride with you`}</T>
          <T v="bodySm" tone="muted">
            Accept to become friends. Their group ride invite then shows here.
          </T>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button label="Accept" icon="check" style={{ flex: 1 }} loading={share.busy} disabled={share.busy} onPress={() => void timelineShare.accept(i)} />
            <Button label="Decline" kind="outline" style={{ flex: 1 }} disabled={share.busy} onPress={() => void timelineShare.decline(i)} />
          </View>
        </Card>
      ))}
      <Field label="Your name in the group" value={name} onChangeText={setName} placeholder="Rider" maxLength={24} autoCapitalize="words" />
      <Card style={{ gap: spacing.md }}>
        <T v="titleLg">Start a group</T>
        <T tone="muted">You get a code to send to the others.</T>
        <Button label="Start a group" icon="group-add" onPress={() => void start()} loading={busy === 'start'} disabled={busy !== null} />
      </Card>
      {!showCode ? (
        <Button label="I have a group code" icon="keyboard" kind="ghost" onPress={() => (animateNext(), setShowCode(true))} />
      ) : (
      <Card style={{ gap: spacing.md }}>
        <T v="titleLg">Join with a code</T>
        <Field
          label="Group code"
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          placeholder="K7QM-4TZP"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={11}
        />
        <ToggleRow icon="visibility" title="Only watch" subtitle="See the group without sharing your position" value={watchOnly} onChange={setWatchOnly} />
        <Button label="Join" icon="login" kind="tonal" onPress={() => void join()} loading={busy === 'join'} disabled={!valid || busy !== null} />
      </Card>
      )}
    </Screen>
  );
}

function InGroup() {
  const inTab = useContext(InTab);
  const g = useGroupRide();
  const { colors: c, settings, setSetting } = useApp();
  const lowBattery = useGroupLowBattery();
  const hidden = useGroupHidden();
  const a = g.active!;
  const session = useSession();
  const riders = useGroupRiders(session.lastFix);
  const f = useFormat();
  const recording = !!session.recording;
  const [busy, setBusy] = useState(false);
  // Build 98: inviting friends has its own tab, so a long friends list doesn't make the page long.
  const [tab, setTab] = useState<'ride' | 'invite'>(g.members.length > 1 ? 'ride' : 'invite');
  const heroInk = useHeroInk();
  // Build 102: notifications to friends, through Firebase, even when their app is closed.
  const [pushing, setPushing] = useState<string | null>(null);
  const [rideSettings, setRideSettings] = useState(false);
  const push = async (type: 'remind' | 'leaving', to?: string, name?: string) => {
    setPushing(to ?? 'all');
    const res = await sendGroupPush(a.code, type, to);
    setPushing(null);
    Alert.alert(res === 'sent' ? (type === 'leaving' ? 'Told the group you are leaving' : `Reminder sent to ${name ?? 'your friend'}`) : 'Notification', GROUP_PUSH_TEXT[res]);
  };
  const code = formatGroupCode(a.code);

  useEffect(() => groupRide.dismissGone(), []);

  const share = () =>
    void Share.share({
      message: `Join my group ride in Tracking App. Open Record, tap the group button and enter the code ${code}`,
    });

  const leave = () => {
    const owner = a.owner;
    Alert.alert(
      owner ? 'End the ride for everyone?' : 'Leave the group?',
      owner ? 'The group and everyone’s positions are deleted.' : 'Your positions are deleted from the group.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: owner ? 'End ride' : 'Leave',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await (owner ? groupRide.end() : groupRide.leave());
            } catch (e) {
              Alert.alert('Could not finish', groupErrorText(e));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <Screen
      back={!inTab}
      title="Group ride"
      subtitle={`${g.members.length} of ${GROUP_MAX_MEMBERS} members`}
      footer={<Button label={a.owner ? 'End ride for everyone' : 'Leave group'} icon={a.owner ? 'stop' : 'logout'} kind={a.owner ? 'danger' : 'outline'} onPress={leave} loading={busy} />}
    >
      {g.error ? <Notice tone="error">{g.error}</Notice> : null}
      {!g.connected ? <Notice tone="warning" icon="cloud-off">No internet right now. The group updates again when you have signal.</Notice> : null}
      {/* Design D: riders count big on the top card, with the small group code and its copy and share buttons. */}
      <HeroCard label="Riders in this group" value={String(g.members.length)} small={` / ${GROUP_MAX_MEMBERS}`}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }} accessible accessibilityLabel={`Group code ${a.code.split('').join(' ')}`}>
          <T v="labelLg" style={{ flex: 1, color: heroInk.ink }} selectable>{`Code ${code}`}</T>
          <IconButton icon="content-copy" label="Copy the group code" size={36} onPress={() => void Clipboard.setStringAsync(code)} />
          <IconButton icon="share" label="Share the group code" size={36} onPress={share} />
        </View>
      </HeroCard>
      <Segmented
        options={[
          { key: 'ride', label: 'Ride', icon: 'groups' },
          { key: 'invite', label: 'Invite friends', icon: 'person-add' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'invite' ? (
        <InviteFriends code={a.code} expiresAt={g.meta?.expiresAt} name={settings.groupName || settings.profileName} members={g.members.map((m) => m.uid)} />
      ) : null}
      <View style={{ display: tab === 'ride' ? 'flex' : 'none', gap: spacing.lg }}>
      {g.members.length > 1 ? (
        <Button label="I'm leaving now" icon="directions-walk" kind="tonal" loading={pushing === 'all'} disabled={pushing !== null} onPress={() => void push('leaving')} />
      ) : null}
      {a.role === 'viewer' ? (
        <Notice icon="visibility">You are watching. Your position is not shared. The riders show on the Record map.</Notice>
      ) : recording && hidden ? (
        <Notice icon="privacy-tip">You are inside your privacy zone, so the group does not see you here. Sharing starts again once you leave it.</Notice>
      ) : recording ? (
        <Notice icon="share-location">Sharing your position with the group while you record.</Notice>
      ) : (
        <Notice icon="share-location">Start recording to share your position. You can already see the others on the Record map.</Notice>
      )}
      {lowBattery && a.role === 'rider' ? (
        <Notice icon="battery-alert">Battery under 15%, so your position goes to the group every 10 seconds to save power.</Notice>
      ) : null}
      <GroupAlertNotice />
      <View style={{ gap: spacing.sm }}>
        <T v="titleMd" tone="muted">{`Riders (${g.members.length})`}</T>
        <Card style={{ gap: 0, paddingVertical: spacing.xs }}>
          {g.members.map((m, i) => {
            const me = m.uid === a.uid;
            const leader = g.meta?.owner === m.uid;
            const on = me ? g.connected : g.presence[m.uid] === true;
            return (
              <View key={m.uid} style={[st.member, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.outlineVariant }]}>
                <View style={[st.dot, { backgroundColor: riders.find((r) => r.uid === m.uid)?.color ?? riderColor(m.slot) }]} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T v="titleMd" numberOfLines={1}>
                    {me ? `${m.name} (you)` : m.name}
                  </T>
                  <T v="bodySm" tone="muted" numberOfLines={1}>
                    {memberLine(on, riders.find((r) => r.uid === m.uid), f.distance)}
                  </T>
                </View>
                {leader ? <Pill label="Leader" tone="primary" /> : null}
                {m.role === 'viewer' ? <Pill label="Watching" icon="visibility" tone="muted" /> : null}
                {!me && !on ? (
                  <IconButton icon="notifications-active" label={`Send ${m.name} a reminder`} size={36} disabled={pushing !== null} onPress={() => void push('remind', m.uid, m.name)} />
                ) : null}
                {a.owner && !me ? (
                  <IconButton
                    icon="person-remove"
                    label={`Remove ${m.name}`}
                    size={36}
                    onPress={() =>
                      Alert.alert(`Remove ${m.name}?`, 'Their positions are deleted from the group.', [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Remove', style: 'destructive', onPress: () => void groupRide.remove(m.uid).catch((e) => Alert.alert('Could not remove', groupErrorText(e))) },
                      ])
                    }
                  />
                ) : null}
              </View>
            );
          })}
        </Card>
      </View>
      {/* Build 104: the less-used switches wait under Ride settings, so the page shows the riders first. */}
      {!rideSettings ? (
        <Button label="Ride settings" icon="tune" kind="ghost" onPress={() => (animateNext(), setRideSettings(true))} />
      ) : (
        <>
      <NearbyCard />
      <Card style={{ paddingVertical: 0 }}>
        <ToggleRow
          icon="notifications"
          title="Alerts about riders"
          subtitle="When a rider stops, leaves your route or is not heard for 2 minutes"
          value={settings.groupAlerts}
          onChange={(v) => void setSetting('groupAlerts', v)}
        />
        {settings.privacyZone && a.role === 'rider' ? (
          <ToggleRow
            icon="privacy-tip"
            title="Hide me in my privacy zone"
            subtitle={`Nothing is shared within ${settings.privacyZone.radius} m of your set point`}
            value={settings.groupHideInZone}
            onChange={(v) => void setSetting('groupHideInZone', v)}
          />
        ) : null}
      </Card>
      {a.owner && g.meta ? (
        <Card style={{ paddingVertical: 0 }}>
          <ToggleRow
            icon="lock-open"
            title="Let new riders join"
            subtitle={g.meta.locked ? 'Closed: the code no longer works' : 'Anyone with the code can join'}
            value={!g.meta.locked}
            onChange={(v) => void groupRide.setLocked(!v).catch((e) => Alert.alert('Could not change this', groupErrorText(e)))}
          />
        </Card>
      ) : null}
        </>
      )}
      </View>
    </Screen>
  );
}

/** Online or offline, then how far away and when last heard, for riders who have sent a position. */
function memberLine(
  on: boolean,
  r: { distance: number | null; seen: string; at: unknown; via: 'online' | 'nearby' | null; freshness: string; paused?: boolean } | undefined,
  distance: (m: number) => string,
): string {
  // Heard from a phone close by with no internet: say so instead of "Offline".
  const close = !on && r?.via === 'nearby' && r.freshness !== 'lost';
  // Build 97: a rider who paused their recording sends nothing until they resume.
  const parts = [r?.paused ? 'Paused' : on ? 'Online' : close ? 'Close by' : 'Offline'];
  if (r?.at) {
    if (r.distance !== null) parts.push(`${distance(r.distance)} away`);
    parts.push(`seen ${r.seen}`);
  }
  return parts.join(' • ');
}

const st = StyleSheet.create({
  emailBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: radii.full, paddingLeft: spacing.lg, paddingRight: 5, height: 52 },
  emailInput: { flex: 1, minWidth: 0, paddingVertical: 0 },
  sendBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 2 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 34, paddingHorizontal: spacing.md, borderRadius: radii.full },
  bubble: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  member: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  dot: { width: 16, height: 16, borderRadius: radii.full, borderWidth: 2, borderColor: '#FFFFFF' },
});

/** Build 103: emails invited from here that still wait for the friend to accept. */
const pendingByEmail = new Set<string>();

/** Build 91: send the group code straight to a friend's app (friends from Settings > Friends). */
function InviteFriends({
  code,
  expiresAt,
  name,
  members = [],
}: {
  code: string;
  expiresAt?: number;
  name?: string;
  members?: string[];
}) {
  const c = useColors();
  const s = useSyncExternalStore(timelineShare.subscribe, () => timelineShare.snapshot);
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [sending, setSending] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  useEffect(() => timelineShare.sync(), []);
  // Build 103: someone invited by email gets the group invite by themselves once they accept.
  useEffect(() => {
    for (const f of s.friends) {
      const key = f.email.trim().toLowerCase();
      if (!pendingByEmail.has(key) || inGroup.has(f.uid)) continue;
      pendingByEmail.delete(key);
      void timelineShare
        .inviteToGroup(f, code, expiresAt ?? Date.now() + 24 * 3_600_000, name || 'A friend')
        .then((ok) => ok && setSent((m) => ({ ...m, [f.uid]: true })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.friends]);
  const inviteEmail = async () => {
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return;
    const f = s.friends.find((x) => x.email.trim().toLowerCase() === e);
    if (f) {
      await invite(f.uid);
    } else {
      pendingByEmail.add(e);
      await timelineShare.invite(e);
    }
    setEmail('');
  };
  // Build 98: a friend already in this group gets no Invite button; once they leave, Invite shows again.
  const inGroup = new Set(members);
  const memberKey = members.join(',');
  useEffect(() => {
    setSent((m) => {
      const joined = Object.keys(m).filter((uid) => inGroup.has(uid));
      if (!joined.length) return m;
      const next = { ...m };
      for (const uid of joined) delete next[uid];
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberKey]);
  const invite = async (uid: string) => {
    const f = s.friends.find((x) => x.uid === uid);
    if (!f) return;
    setSending(uid);
    const ok = await timelineShare.inviteToGroup(
      f,
      code,
      expiresAt ?? Date.now() + 24 * 3_600_000,
      name || 'A friend',
    );
    setSending(null);
    if (ok) setSent((m) => ({ ...m, [uid]: true }));
  };
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={{ gap: 2 }}>
        <T v="titleMd">Invite friends</T>
        <T v="bodySm" tone="muted">
          They get a Join card in the app.
        </T>
      </View>
      {s.notice ? <Notice icon="check-circle">{s.notice}</Notice> : null}
      {s.error ? <Notice tone="error">{s.error}</Notice> : null}
      {!s.ready ? (
        <T tone="muted">
          Sign in with your confirmed email account (You, Account) to invite friends in the app.
        </T>
      ) : (
        <View
          style={[
            st.emailBox,
            {
              backgroundColor: c.surfaceContainerLowest,
              borderColor: emailOk ? c.primary : c.outlineVariant,
            },
          ]}
        >
          <Icon name="alternate-email" size={18} color={c.onSurfaceVariant} />
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Invite by email"
            placeholderTextColor={c.outline}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="send"
            onSubmitEditing={() => emailOk && void inviteEmail()}
            accessibilityLabel="Friend's email"
            style={[typeStyle('bodyLg'), st.emailInput, { color: c.onSurface }]}
          />
          <Pressable
            onPress={() => void inviteEmail()}
            disabled={s.busy || !emailOk}
            accessibilityRole="button"
            accessibilityLabel="Send invite"
            style={[st.sendBtn, { backgroundColor: emailOk ? c.primary : c.surfaceContainerHigh }]}
          >
            {s.busy ? (
              <ActivityIndicator size="small" color={c.onPrimary} />
            ) : (
              <Icon
                name="arrow-upward"
                size={20}
                color={emailOk ? c.onPrimary : c.onSurfaceVariant}
              />
            )}
          </Pressable>
        </View>
      )}
      {!s.ready || !s.friends.length ? null : (
        <View style={{ gap: spacing.xs }}>
          <T v="labelMd" tone="muted">{`Your friends · ${s.friends.length}`}</T>
          {s.friends.map((f, idx) => {
            const joined = inGroup.has(f.uid);
            const done = !!sent[f.uid];
            const sub = f.email && f.email.split('@')[0] !== f.name ? f.email : null;
            return (
              <View
                key={f.uid}
                style={[
                  st.friendRow,
                  idx > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: c.outlineVariant,
                  },
                ]}
              >
                <View style={[st.avatar, { backgroundColor: riderColor(idx + 1) }]}>
                  <T v="labelLg" style={{ color: '#FFFFFF' }}>
                    {(f.name.trim()[0] ?? '?').toUpperCase()}
                  </T>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T v="bodyLg" numberOfLines={1}>
                    {f.name}
                  </T>
                  {sub ? (
                    <T v="bodySm" tone="muted" numberOfLines={1}>
                      {sub}
                    </T>
                  ) : null}
                </View>
                {joined ? (
                  <Pill label="In the group" icon="check" tone="primary" />
                ) : (
                  <Pressable
                    onPress={() => void invite(f.uid)}
                    disabled={sending !== null || done}
                    accessibilityRole="button"
                    accessibilityLabel={done ? `${f.name} invited` : `Invite ${f.name}`}
                    style={({ pressed }) => [
                      st.chip,
                      done
                        ? { backgroundColor: c.surfaceContainerHigh }
                        : { borderColor: c.primary, borderWidth: 1 },
                      { opacity: pressed ? 0.7 : sending !== null && sending !== f.uid ? 0.5 : 1 },
                    ]}
                  >
                    {sending === f.uid ? (
                      <ActivityIndicator size="small" color={c.primary} />
                    ) : (
                      <Icon
                        name={done ? 'check' : 'person-add-alt-1'}
                        size={16}
                        color={done ? c.onSurfaceVariant : c.primary}
                      />
                    )}
                    <T v="labelMd" style={{ color: done ? c.onSurfaceVariant : c.primary }}>
                      {done ? 'Invited' : 'Invite'}
                    </T>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      )}
    </Card>
  );
}
