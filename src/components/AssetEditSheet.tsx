import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Sheet from '../ui/Sheet';
import Field from '../ui/Field';
import Button from '../ui/Button';
import Txt from '../ui/Txt';
import { useLedger } from '../state/ledger';
import type { AssetItem } from '../types';
import { formatWon } from '../utils';
import { colors, radius } from '../theme';

/** 자금현황 한 줄의 사람별 금액 고치기 (수식 칸은 읽기만) */
export default function AssetEditSheet({ item, people, onClose }: { item: AssetItem | null; people: string[]; onClose: () => void }) {
  return (
    <Sheet visible={!!item} onClose={onClose} title={item ? item.name : ''}>
      {item && <EditBody key={item.row} item={item} people={people} onClose={onClose} />}
    </Sheet>
  );
}

function EditBody({ item, people, onClose }: { item: AssetItem; people: string[]; onClose: () => void }) {
  const L = useLedger();
  const [vals, setVals] = useState(item.values.map((v) => (v.value === null ? '' : String(v.value))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      for (let i = 0; i < item.values.length; i++) {
        const cell = item.values[i];
        if (!cell.editable) continue;
        const next = vals[i] === '' ? null : Number(vals[i]);
        if (next === cell.value) continue;
        await L.setAsset(item.row, cell.col, next, item.name);
      }
      L.showToast(`${item.name} 금액을 고쳤어요`);
      onClose();
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 14 }}>
      {!!item.place && (
        <Txt v="label" color={colors.text3}>
          {item.place}
        </Txt>
      )}
      {item.values.map((cell, i) =>
        cell.editable ? (
          <Field key={i} label={people[i] || `${i + 1}`} money value={vals[i]} onChangeText={(t) => setVals((v) => v.map((x, j) => (j === i ? t : x)))} placeholder="없으면 비워 두세요" />
        ) : (
          <View key={i} style={styles.locked}>
            <Txt v="label" weight="600" color={colors.text2}>
              {people[i]}
            </Txt>
            <Txt v="body" weight="700" num>
              {cell.value === null ? '-' : formatWon(cell.value)}
            </Txt>
            <Txt v="caption" color={colors.text3}>
              시트 수식으로 자동 계산돼요 (예: 공동저축 = 토스 이체 합계)
            </Txt>
          </View>
        ),
      )}
      {!!error && (
        <Txt v="label" color={colors.red}>
          {error}
        </Txt>
      )}
      <Button title="저장" onPress={save} loading={busy} disabled={!item.values.some((v) => v.editable)} />
    </View>
  );
}


const styles = StyleSheet.create({
  locked: { backgroundColor: colors.bgGray, borderRadius: radius.md, padding: 14, gap: 4 },
});
