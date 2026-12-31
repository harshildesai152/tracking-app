import { MaterialIcons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { BottomTabBar } from 'expo-router/tabs';
import { useEffect, useRef } from 'react';
import { Animated, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
      return <TabPill focused={focused} name={name} color={override ?? (focused ? colors.onPrimaryContainer : (color as string))} pill={colors.primaryContainer} />;
    };

  return (
    <Tabs
      // The music bar sits just above the tabs while music is on; without music the tabs are as before.
      tabBar={(props) => (
        <View>
          <BottomTabBar {...props} />
        </View>
      )}
      screenOptions={{
        headerShown: false,
        // Design D: the bar takes the card colour; the open tab sits on a lime pill.
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.onSurfaceVariant,
        // Leave room for the phone's gesture bar so it never covers the labels.
        tabBarStyle: {
          backgroundColor: colors.surfaceContainerLowest,
          borderTopColor: dark ? 'rgba(255,255,255,0.06)' : colors.outlineVariant,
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
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: icon('dashboard') }} />
      <Tabs.Screen name="discover" options={{ title: 'Discover', tabBarIcon: icon('explore') }} />
      {/* Plan opens from Today and Saved, so the bar keeps six tabs. */}
      <Tabs.Screen name="plan" options={{ title: 'Plan', href: null }} />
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

/** Build 104: the open tab's pill grows in with a small spring. */
function TabPill({ focused, name, color, pill }: { focused: boolean; name: IconName; color: string; pill: string }) {
  const v = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: focused ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
  }, [focused, v]);
  return (
    <View style={{ width: 56, height: 32, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', width: 56, height: 32, borderRadius: 16, backgroundColor: pill, opacity: v, transform: [{ scaleX: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }} />
      <MaterialIcons name={name} size={24} color={color} />
    </View>
  );
}
