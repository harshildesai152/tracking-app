import { spacing } from '@tracking/ui-tokens';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { Alert, View } from 'react-native';
import { Screen } from '../components/Screen';
import { Button, Card, Field, IconButton, ListRow, Notice, SectionTitle, T } from '../components/ui';
import { takeOutgoing, setOutgoing, timelineShare, type Friend } from '../lib/timelineShare';
import { useAccount } from '../state/useAccount';

/** Friends to share timelines with (added in build 82): invite by email, accept, send. */
export default function FriendsScreen() {
  const s = useSyncExternalStore(timelineShare.subscribe, () => timelineShare.snapshot);
  const a = useAccount();
  const [email, setEmail] = useState('');
  const [outgoing, setOut] = useState(() => takeOutgoing());
  useFocusEffect(
    useCallback(() => {
      timelineShare.clearMessages();
      timelineShare.sync();
      void timelineShare.receive();
      setOut(takeOutgoing());
    }, []),
  );

  const send = async (f: Friend) => {
    if (!outgoing) return;
    const ok = await timelineShare.send(f, outgoing.doc, outgoing.kind, outgoing.sport);
    if (ok) {
      setOutgoing(null);
      setOut(null);
    }
  };
  const remove = (f: Friend) =>
    Alert.alert(`Remove ${f.name}?`, 'You both stop being able to send each other timelines. Timelines already saved stay on each phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void timelineShare.removeFriend(f) },
    ]);

  return (
    <Screen title="Friends" subtitle="Share timelines phone to phone">
      {!s.ready ? (
        <Card style={{ gap: spacing.sm }}>
          <T v="titleMd">Sign in to share with friends</T>
          <T tone="muted">
            {a.email && !a.verified
              ? 'Confirm your email first. Then you can invite friends and send them timelines.'
              : 'Sharing timelines needs your email account, so only the friend you invite can get them.'}
          </T>
          <Button label="Account" icon="person" kind="tonal" onPress={() => router.push('/settings/account')} />
        </Card>
      ) : (
        <>
          {s.error ? (
            <Notice tone="error" icon="error-outline">
              {s.error}
            </Notice>
          ) : null}
          {s.notice ? <Notice icon="check-circle">{s.notice}</Notice> : null}

          {outgoing ? (
            <Card style={{ gap: spacing.sm }}>
              <T v="titleMd">{`Send ${outgoing.doc.name || 'this timeline'}`}</T>
              <T tone="muted">Only the friend you pick can open it. It waits up to 7 days for their phone, then it is deleted from the internet.</T>
              {s.friends.length === 0 ? <T tone="muted">Invite a friend below first. You can send once they accept.</T> : null}
              {s.friends.map((f) => (
                <ListRow key={f.uid} icon="person" title={f.name} subtitle={f.email} right={<Button label="Send" icon="send" compact loading={s.busy} disabled={s.busy} onPress={() => void send(f)} />} />
              ))}
              <Button label="Don't send" kind="ghost" onPress={() => (setOutgoing(null), setOut(null))} />
            </Card>
          ) : null}

          {s.invites.length > 0 ? (
            <>
              <SectionTitle>Invites for you</SectionTitle>
              {s.invites.map((i) => (
                <Card key={i.from} style={{ gap: spacing.sm }}>
                  <ListRow icon="person-add" title={i.name} subtitle={`${i.email} wants to share timelines with you`} />
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <Button label="Accept" icon="check" style={{ flex: 1 }} loading={s.busy} disabled={s.busy} onPress={() => void timelineShare.accept(i)} />
                    <Button label="Decline" kind="outline" style={{ flex: 1 }} disabled={s.busy} onPress={() => void timelineShare.decline(i)} />
                  </View>
                </Card>
              ))}
            </>
          ) : null}

          <Card style={{ gap: spacing.sm }}>
            <T v="titleMd">Invite a friend</T>
            <T tone="muted">Your friend sees the invite in Friends after signing in with this email. It waits 7 days.</T>
            <Field label="Friend's email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" maxLength={120} />
            <Button
              label="Send invite"
              icon="person-add"
              loading={s.busy}
              disabled={s.busy || !/^\S+@\S+\.\S+$/.test(email.trim())}
              onPress={() => void timelineShare.invite(email).then(() => (timelineShare.snapshot.error ? null : setEmail('')))}
            />
          </Card>

          <SectionTitle>Friends</SectionTitle>
          {s.friends.length === 0 ? <T tone="muted">No friends yet.</T> : null}
          {s.friends.map((f) => (
            <ListRow key={f.uid} icon="person" title={f.name} subtitle={f.email} right={<IconButton icon="person-remove" label={`Remove ${f.name}`} size={36} onPress={() => remove(f)} />} />
          ))}

          {s.sent.length > 0 ? (
            <>
              <SectionTitle>Invites you sent</SectionTitle>
              {s.sent.map((x) => (
                <ListRow key={x.key} icon="schedule-send" title={x.email} subtitle="Waiting for them to accept" right={<IconButton icon="close" label={`Cancel the invite to ${x.email}`} size={36} onPress={() => void timelineShare.cancelInvite(x)} />} />
              ))}
            </>
          ) : null}

          {s.received.length > 0 ? (
            <>
              <SectionTitle>Received</SectionTitle>
              {s.received.slice(0, 20).map((r) => (
                <ListRow
                  key={r.id}
                  icon={r.routeId ? 'route' : 'error-outline'}
                  title={r.name}
                  subtitle={r.error ? `From ${r.from}. ${r.error}` : `From ${r.from}. Saved in your routes`}
                  onPress={r.routeId ? () => router.push(`/route/${r.routeId}`) : undefined}
                />
              ))}
            </>
          ) : null}

          <T v="bodySm" tone="muted">
            Timelines are locked on your phone so only your friend's phone can open them. They pass through the internet only until your friend's phone saves them, and are never kept there.
          </T>
        </>
      )}
    </Screen>
  );
}
