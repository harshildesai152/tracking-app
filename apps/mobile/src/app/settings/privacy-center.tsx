import { router } from 'expo-router';
import { Alert } from 'react-native';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { ListRow, ToggleRow } from '../../components/ui';
import { groupRide } from '../../lib/groupRide';
import { useApp } from '../../state/app';
import { useGroupRide } from '../../state/useGroupRide';

export default function VisibilityPrivacyScreen() {
  const { settings, setSetting } = useApp();
  const g = useGroupRide();
  const inGroup = !!g.active;

  /** Leaves the open group first, because nothing may keep sending once group rides are off. */
  const leaveThen = (title: string, message: string, then: () => void) => {
    if (!inGroup) {
      then();
      return;
    }
    const owner = !!g.active?.owner;
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: owner ? 'End ride for everyone' : 'Leave group',
        style: 'destructive',
        onPress: () => {
          void (owner ? groupRide.end() : groupRide.leave()).catch(() => {}).finally(then);
        },
      },
    ]);
  };

  const toggleGroups = (v: boolean) => {
    if (v) {
      void setSetting('groupRides', true);
      return;
    }
    leaveThen('Turn off group rides?', 'You are in a group ride now. You leave it first, and your position stops being shared.', () => void setSetting('groupRides', false));
  };

  const withdraw = () => {
    const done = () => void setSetting('groupConsentAt', null);
    if (inGroup) {
      leaveThen('Withdraw consent?', 'You are in a group ride now. You leave it first, and your position stops being shared.', done);
      return;
    }
    Alert.alert('Withdraw consent?', 'Group rides ask for your consent again before you start or join one.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Withdraw', style: 'destructive', onPress: done },
    ]);
  };

  const consented = settings.groupConsentAt ? new Date(settings.groupConsentAt).toLocaleDateString() : null;

  return (
    <Screen title="Visibility and privacy" subtitle="What stays on your phone and what can leave it">
      <SettingsGroup title="Your activities" note="There is no account. Activities, routes, photos and your location history are only stored on this phone. Nothing is shared unless you share it yourself or join a group ride.">
        <ListRow icon="privacy-tip" title="Privacy zone" subtitle={settings.privacyZone ? `${settings.privacyZone.radius} m around a set point, left out of shared files` : 'Not set'} onPress={() => router.push('/settings/privacy')} />
        <ListRow icon="home" title="Home address" subtitle={settings.homeAddress ? 'Set, only you can see it' : 'Not set'} onPress={() => router.push('/settings/home')} />
      </SettingsGroup>
      <SettingsGroup title="Online services" note="When this is off, the app works fully offline with saved maps, and no position is sent anywhere. Planning a route sends its points to the route server (the free FOSSGIS server, or openrouteservice if you add your own key).">
        <ToggleRow
          icon="cloud"
          title="Weather, place search, trails and place names"
          subtitle="Only when you use these features"
          value={settings.allowOnlineServices}
          onChange={(v) => setSetting('allowOnlineServices', v)}
        />
      </SettingsGroup>
      <SettingsGroup
        title="Group rides"
        note="Only while you are in a group, your position goes to the people in it, through Google Firebase online or straight to phones close by. The group and its positions are removed when the leader ends it or everyone leaves. Your own line in a group starts afresh each time you record."
      >
        <ToggleRow icon="groups" title="Group rides" subtitle={settings.groupRides ? 'The group button shows on the map' : 'Hidden, nothing is shared'} value={settings.groupRides} onChange={toggleGroups} />
        {settings.groupRides ? (
          <ListRow icon="group-add" title="Open group ride" subtitle={inGroup ? `In a group with ${g.members.length} ${g.members.length === 1 ? 'member' : 'members'}` : 'Start a group or join one with a code'} onPress={() => router.navigate('/rides')} />
        ) : null}
        {consented ? <ListRow icon="verified-user" title="Withdraw consent" subtitle={`You agreed on ${consented}`} onPress={withdraw} /> : null}
      </SettingsGroup>
      <SettingsGroup title="Your data">
        <ListRow icon="storage" title="Backup, restore and storage" subtitle="Make a copy of everything, or bring one back" onPress={() => router.push('/settings/storage')} />
      </SettingsGroup>
    </Screen>
  );
}
