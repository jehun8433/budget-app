import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Txt from '../ui/Txt';
import { useLedger } from '../state/ledger';

export default function Toast() {
  const { toast } = useLedger();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + 96 }]}>
      <View style={styles.toast}>
        <Txt v="label" weight="600" color="#fff" align="center">
          {toast}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 20 },
  toast: { backgroundColor: 'rgba(25,28,34,0.94)', borderRadius: 14, paddingVertical: 13, paddingHorizontal: 18, maxWidth: 520 },
});
