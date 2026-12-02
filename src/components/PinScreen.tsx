import { useState } from 'react';
import {ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import Text from '../ui/Txt';
import { colors, font } from '../theme';

interface Props {
  message: string;
  locked: boolean;
  onSubmit: (pin: string) => Promise<void>;
  onOther: () => void;
}

export default function PinScreen({ message, locked, onSubmit, onOther }: Props) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!pin.trim() || busy) return;
    setBusy(true);
    try {
      await onSubmit(pin.trim());
    } finally {
      setBusy(false);
      setPin('');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Text style={styles.lock}>🔒</Text>
      <Text style={styles.title}>PIN을 입력해 주세요</Text>
      <Text style={styles.lead}>가계부 시트에 설정한 PIN이에요. 이 휴대폰에서는 한 번만 입력하면 돼요.</Text>
      <TextInput
        style={[styles.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}]}
        value={pin}
        onChangeText={setPin}
        onSubmitEditing={submit}
        placeholder="PIN"
        placeholderTextColor={colors.faint}
        secureTextEntry
        keyboardType="number-pad"
        autoFocus
        maxLength={20}
      />
      {!!message && <Text style={[styles.msg, locked && { color: colors.warn }]}>{message}</Text>}
      <Pressable onPress={submit} style={[styles.btn, (!pin.trim() || busy) && { opacity: 0.5 }]} disabled={!pin.trim() || busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>확인</Text>}
      </Pressable>
      <Pressable onPress={onOther} style={{ alignItems: 'center', paddingVertical: 14 }}>
        <Text style={styles.other}>다른 시트 연결하기</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 24, paddingTop: 60, maxWidth: 420, width: '100%', alignSelf: 'center', alignItems: 'stretch' },
  lock: { fontSize: 44, textAlign: 'center' },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, textAlign: 'center', marginTop: 12 },
  lead: { fontSize: 14, color: colors.sub, textAlign: 'center', lineHeight: 21, marginTop: 8, marginBottom: 24 },
  input: {
    fontFamily: font,
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingVertical: 14,
    fontSize: 24,
    letterSpacing: 8,
    textAlign: 'center',
    color: colors.text,
  },
  msg: { marginTop: 10, color: colors.expense, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  btn: { marginTop: 16, backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  other: { color: colors.sub, fontSize: 14, textDecorationLine: 'underline' },
});
