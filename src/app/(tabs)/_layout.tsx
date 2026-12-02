import { Tabs, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import Pressy from '../../ui/Pressy';
import Txt from '../../ui/Txt';
import { useGate } from '../../components/Gate';
import { colors } from '../../theme';

const TABS: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap; iconOn: keyof typeof Ionicons.glyphMap }> = {
  index: { label: '홈', icon: 'home-outline', iconOn: 'home' },
  history: { label: '내역', icon: 'receipt-outline', iconOn: 'receipt' },
  stats: { label: '통계', icon: 'pie-chart-outline', iconOn: 'pie-chart' },
  settings: { label: '설정', icon: 'settings-outline', iconOn: 'settings' },
};

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const items = state.routes.map((r, i) => {
    const t = TABS[r.name];
    const on = state.index === i;
    return (
      <Pressy key={r.key} haptic scale={0.9} style={styles.tab} onPress={() => !on && navigateToTab(r.key)}>
        <Ionicons name={on ? t.iconOn : t.icon} size={24} color={on ? colors.text : colors.text4} />
        <Txt v="tiny" color={on ? colors.text : colors.text4} style={{ marginTop: 3 }}>
          {t.label}
        </Txt>
      </Pressy>
    );
  });
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {items.slice(0, 2)}
      <View style={styles.tab}>
        <Pressy haptic scale={0.9} onPress={() => router.push('/entry')} style={styles.add} accessibilityLabel="지출 입력">
          <Ionicons name="add" size={30} color="#fff" />
        </Pressy>
      </View>
      {items.slice(2)}
    </View>
  );
}

export default function TabsLayout() {
  const gate = useGate();
  if (gate) return gate;
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="history" />
      <Tabs.Screen name="stats" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.fillStrong,
    paddingTop: 6,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 52 },
  add: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
