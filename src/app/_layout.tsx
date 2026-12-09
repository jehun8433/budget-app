import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LedgerProvider } from '../state/ledger';
import Toast from '../components/Toast';
import TopInsetBoost from '../components/TopInsetBoost';
import { colors } from '../theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <TopInsetBoost>
        <LedgerProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="entry" options={{ presentation: 'modal' }} />
            <Stack.Screen name="row/[row]" options={{ presentation: 'modal' }} />
            <Stack.Screen name="price" options={{ presentation: 'modal' }} />
            <Stack.Screen name="setup" options={{ presentation: 'modal' }} />
          </Stack>
          <Toast />
        </LedgerProvider>
      </TopInsetBoost>
    </SafeAreaProvider>
  );
}
