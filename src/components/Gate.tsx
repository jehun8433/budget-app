import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import SetupScreen from './SetupScreen';
import PinScreen from './PinScreen';
import ScriptGuide from './ScriptGuide';
import Txt from '../ui/Txt';
import Button from '../ui/Button';
import { isPinError } from '../api';
import { useLedger } from '../state/ledger';
import { colors } from '../theme';

/** 연결 전 / PIN 필요 / 시트 코드 업데이트 필요 화면. 해당 없으면 null */
export function useGate(): React.ReactElement | null {
  const L = useLedger();
  if (!L.ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  if (!L.backend)
    return (
      <SafeAreaView style={styles.page} edges={['top']}>
        <SetupScreen initialUrl={L.config.url} onConnect={L.connect} onDemo={L.startDemo} />
      </SafeAreaView>
    );
  if (L.blocker && isPinError(L.blocker))
    return (
      <SafeAreaView style={styles.page} edges={['top']}>
        <PinScreen
          message={L.blocker.code === 'PIN_REQUIRED' ? '' : L.blocker.message}
          locked={L.blocker.code === 'PIN_LOCKED'}
          onSubmit={L.submitPin}
          onOther={() => router.push('/setup')}
        />
      </SafeAreaView>
    );
  if (L.blocker)
    return (
      <SafeAreaView style={[styles.page, { backgroundColor: colors.bgGray }]} edges={['top']}>
        <ScrollView contentContainerStyle={styles.fix}>
          <Txt v="title">시트 쪽 설정이 필요해요</Txt>
          <Txt v="body" color={colors.text2} style={{ marginTop: 8, marginBottom: 20 }}>
            {L.blocker.message}
          </Txt>
          <ScriptGuide />
          <Button title="다 했어요, 다시 연결" onPress={L.refresh} loading={L.loading} style={{ marginTop: 20 }} />
          <Button title="다른 시트 연결하기" kind="ghost" size="md" onPress={() => router.push('/setup')} style={{ marginTop: 8 }} />
        </ScrollView>
      </SafeAreaView>
    );
  if (!L.data)
    return (
      <SafeAreaView style={[styles.page, styles.center]} edges={['top']}>
        {L.loading || !L.error ? (
          <>
            <ActivityIndicator color={colors.primary} />
            <Txt v="label" color={colors.text3} style={{ marginTop: 12 }}>
              가계부를 불러오는 중…
            </Txt>
          </>
        ) : (
          <>
            <Txt style={{ fontSize: 40 }}>😥</Txt>
            <Txt v="body" color={colors.text2} align="center" style={{ marginTop: 12, marginBottom: 20, paddingHorizontal: 32 }}>
              {L.error}
            </Txt>
            <Button title="다시 시도" size="md" onPress={L.refresh} />
          </>
        )}
      </SafeAreaView>
    );
  return null;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  fix: { padding: 20, paddingBottom: 60, maxWidth: 560, width: '100%', alignSelf: 'center' },
});
