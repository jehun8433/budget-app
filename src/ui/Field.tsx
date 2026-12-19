import { Platform, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import Txt from './Txt';
import { revealOnFocus } from './Sheet';
import { colors, font, radius } from '../theme';

/** 이름표 + 입력칸 */
export default function Field({ label, money, value, onChangeText, ...rest }: TextInputProps & { label: string; money?: boolean }) {
  const shown = money && value ? Number(String(value).replace(/[^0-9]/g, '') || 0).toLocaleString('ko-KR') : value;
  return (
    <View style={{ gap: 6 }}>
      <Txt v="label" weight="600" color={colors.text2}>
        {label}
      </Txt>
      <View style={styles.box}>
        <TextInput
          {...rest}
          value={shown}
          onChangeText={(t) => onChangeText?.(money ? t.replace(/[^0-9]/g, '') : t)}
          keyboardType={money ? 'number-pad' : rest.keyboardType}
          placeholderTextColor={colors.text4}
          onFocus={(e) => {
            revealOnFocus(e);
            rest.onFocus?.(e);
          }}
          style={[styles.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}]}
        />
        {money && (
          <Txt v="body" weight="600" color={colors.text3}>
            원
          </Txt>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.fill, borderRadius: radius.md, paddingHorizontal: 16, height: 52 },
  input: { flex: 1, minWidth: 0, fontFamily: font, fontSize: 16, color: colors.text, height: 52 },
});
