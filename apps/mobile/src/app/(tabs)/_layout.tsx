import { MaterialIcons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { typeStyle } from '../../components/ui';
import { useApp } from '../../state/app';
import { useSession } from '../../state/useSession';

export default function TabsLayout() {
  const { colors, settings } = useApp();
  const s = useSession();
  if (!settings.onboarded) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.onSurfaceVariant,
        tabBarStyle: { backgroundColor: colors.surfaceContainerLowest, borderTopColor: colors.outlineVariant, height: 64 },
        tabBarLabelStyle: typeStyle('labelSm'),
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Discover', tabBarIcon: ({ color }) => <MaterialIcons name="explore" size={24} color={color as string} /> }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan', tabBarIcon: ({ color }) => <MaterialIcons name="route" size={24} color={color as string} /> }} />
      <Tabs.Screen
        name="navigate"
        options={{
          title: s.activityId ? 'Recording' : 'Navigate',
          tabBarIcon: ({ color }) => <MaterialIcons name={s.activityId ? 'fiber-manual-record' : 'near-me'} size={24} color={s.activityId ? colors.error : (color as string)} />,
        }}
      />
      <Tabs.Screen name="saved" options={{ title: 'Saved', tabBarIcon: ({ color }) => <MaterialIcons name="bookmarks" size={24} color={color as string} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color }) => <MaterialIcons name="person" size={24} color={color as string} /> }} />
    </Tabs>
  );
}
