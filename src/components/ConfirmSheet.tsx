import { useState } from 'react';
import { View } from 'react-native';
import Sheet from '../ui/Sheet';
import Txt from '../ui/Txt';
import Button from '../ui/Button';
import { colors } from '../theme';

interface Props {
  visible: boolean;
  title: string;
  desc?: string;
  confirmLabel?: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export default function ConfirmSheet({ visible, title, desc, confirmLabel = '확인', danger, onClose, onConfirm }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => {
    setError('');
    setBusy(false);
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={close} title={title}>
      {!!desc && (
        <Txt v="body" color={colors.text2} style={{ marginBottom: 16 }}>
          {desc}
        </Txt>
      )}
      {!!error && (
        <Txt v="label" color={colors.red} style={{ marginBottom: 12 }}>
          {error}
        </Txt>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="취소" kind="secondary" onPress={close} style={{ flex: 1 }} />
        <Button
          title={confirmLabel}
          kind={danger ? 'danger' : 'primary'}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            setError('');
            try {
              await onConfirm();
              close();
            } catch (e: any) {
              setError(e?.message || '처리하지 못했어요');
              setBusy(false);
            }
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Sheet>
  );
}
