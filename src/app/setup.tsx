import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import SetupScreen from '../components/SetupScreen';
import { useLedger } from '../state/ledger';
import { colors } from '../theme';

export default function SetupRoute() {
  const L = useLedger();
  const done = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <SetupScreen
        initialUrl={L.config.url}
        onConnect={async (u, p) => {
          await L.connect(u, p);
          done();
        }}
        onDemo={async () => {
          await L.startDemo();
          done();
        }}
        onCancel={done}
      />
    </SafeAreaView>
  );
}
