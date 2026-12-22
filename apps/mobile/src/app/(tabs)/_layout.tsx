import { MaterialIcons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { BottomTabBar } from 'expo-router/tabs';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MusicBar } from '../../components/MusicBar';
import { typeStyle } from '../../components/ui';
import { useApp } from '../../state/app';
import { useSession } from '../../state/useSession';
import { useGroupRide } from '../../state/useGroupRide';

type IconName = keyof typeof MaterialIcons.glyphMap;

export default function TabsLayout() {
  const { colors, settings, dark } = useApp();
  const s = useSession();
  const g = useGroupRide();
  const insets = useSafeAreaInsets();
  if (!settings.onboarded) return <Redirect href="/onboarding" />;

  // The open tab gets a filled pill behind its icon and a bold label, so it is easy to see
  // which page you are on.
  const icon = (name: IconName, override?: string) =>
    function TabIcon({ color, focused }: { color: unknown; focused: boolean }) {
      return (
        <View style={{ width: 48, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' }}>
          <MaterialIcons name={name} size={24} color={override ?? (color as string)} />
        </View>
      );
    };

  return (
    <Tabs
      // The music bar sits just above the tabs while music is on; without music the tabs are as before.
      tabBar={(props) => (
        <View>
          <MusicBar inTabs />
          <BottomTabBar {...props} />
        </View>
      )}
      screenOptions={{
        headerShown: false,
        // Build 91: a white bar with the purple accent in the light theme; dark keeps the charcoal bar with lime.
        tabBarActiveTintColor: dark ? '#C8F25A' : colors.primary,
        tabBarInactiveTintColor: dark ? '#9A9AA6' : colors.onSurfaceVariant,
        // Leave room for the phone's gesture bar so it never covers the labels.
        tabBarStyle: {
          backgroundColor: dark ? '#1A1A1E' : colors.surfaceContainerLowest,
          borderTopColor: dark ? 'transparent' : colors.outlineVariant,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          height: 68 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 8),
        },
        tabBarItemStyle: { paddingVertical: 2 },
        tabBarLabel: ({ focused, color, children }) => (
          <Text style={[typeStyle(focused ? 'labelMd' : 'labelSm'), { color: focused ? colors.onSurface : (color as string), marginTop: 2 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
            {children}
          </Text>
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Discover', tabBarIcon: icon('explore') }}
      />
      <Tabs.Screen name="plan" options={{ title: 'Plan', tabBarIcon: icon('route') }} />
      <Tabs.Screen
        name="navigate"
        options={{
          title: s.activityId ? 'Recording' : 'Record',
          tabBarIcon: s.activityId ? icon('fiber-manual-record', colors.error) : icon('near-me'),
        }}
      />
      {/* Group ride has its own tab. It hides when group rides are turned off. */}
      <Tabs.Screen
        name="rides"
        options={{
          title: 'Group',
          href: settings.groupRides ? undefined : null,
          tabBarIcon: icon('groups'),
          tabBarBadge: g.active && g.members.length > 0 ? g.members.length : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.tertiary, color: colors.onTertiary, fontSize: 11 },
        }}
      />
      <Tabs.Screen name="saved" options={{ title: 'Saved', tabBarIcon: icon('bookmarks') }} />
      {/* Progress keeps its page, opened from the card on You, so the bar has six tabs. */}
      <Tabs.Screen name="progress" options={{ title: 'Progress', href: null }} />
      <Tabs.Screen name="profile" options={{ title: 'You', tabBarIcon: icon('person') }} />
    </Tabs>
  );
}
