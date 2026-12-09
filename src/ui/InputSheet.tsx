import { useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import Sheet from "./Sheet";
import Txt from "./Txt";
import Button from "./Button";
import { colors, font, radius } from "../theme";

export interface Field {
  key: string;
  label: string;
  placeholder?: string;
  value?: string;
  optional?: boolean;
  numeric?: boolean; // 숫자 키패드
}

interface Props {
  visible: boolean;
  title: string;
  desc?: string;
  fields: Field[];
  submitLabel?: string;
  onClose: () => void;
  onSubmit: (values: Record<string, string>) => Promise<void>;
}

/** 글자 입력 선택창 (추가하기 등) */
export default function InputSheet(props: Props) {
  return (
    <Sheet visible={props.visible} onClose={props.onClose} title={props.title}>
      {props.visible && <Body {...props} />}
    </Sheet>
  );
}

function Body({
  desc,
  fields,
  submitLabel = "추가",
  onClose,
  onSubmit,
}: Props) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.value ?? ""])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = fields.every((f) => f.optional || values[f.key]?.trim());

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit(
        Object.fromEntries(
          Object.entries(values).map(([k, v]) => [k, v.trim()]),
        ),
      );
      onClose();
    } catch (e: any) {
      setError(e?.message || "저장하지 못했어요");
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 14, flexShrink: 1 }}>
      <ScrollView
        style={{ flexGrow: 0, flexShrink: 1 }}
        contentContainerStyle={{ gap: 14 }}
        keyboardShouldPersistTaps="handled"
      >
        {!!desc && (
          <Txt v="label" color={colors.text3}>
            {desc}
          </Txt>
        )}
        {fields.map((f, i) => (
          <View key={f.key} style={{ gap: 6 }}>
            <Txt v="label" weight="600" color={colors.text2}>
              {f.label}
              {f.optional ? " (선택)" : ""}
            </Txt>
            <TextInput
              style={[
                styles.input,
                Platform.OS === "web"
                  ? ({ outlineStyle: "none" } as object)
                  : {},
              ]}
              value={values[f.key]}
              onChangeText={(t) => {
                setValues((v) => ({ ...v, [f.key]: t }));
                setError("");
              }}
              placeholder={f.placeholder}
              placeholderTextColor={colors.text4}
              autoFocus={i === 0}
              keyboardType={f.numeric ? "decimal-pad" : "default"}
              maxLength={30}
              returnKeyType={i === fields.length - 1 ? "done" : "next"}
              onSubmitEditing={i === fields.length - 1 ? submit : undefined}
            />
          </View>
        ))}
      </ScrollView>
      {!!error && (
        <Txt v="label" color={colors.red}>
          {error}
        </Txt>
      )}
      <Button
        title={submitLabel}
        onPress={submit}
        disabled={!ready}
        loading={busy}
        style={{ marginTop: 4 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    fontFamily: font,
    backgroundColor: colors.fill,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    height: 52,
    fontSize: 16,
    color: colors.text,
  },
});
