import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import ConfirmSheet from './ConfirmSheet';
import Txt from '../ui/Txt';
import Button from '../ui/Button';
import { useLedger } from '../state/ledger';
import type { LedgerData } from '../types';
import { colors, radius } from '../theme';

/** 다음에 만들 연도와 지금 가장 최근 탭 */
export function nextYearInfo(data: LedgerData | null, today = new Date()) {
  const tabs = data?.ledgerTabs ?? [];
  if (!tabs.length) return null;
  const latest = tabs[0];
  const maxYear = Math.max(...tabs.map((t) => t.year || 0));
  const year = maxYear + 1;
  // 12월 15일부터, 또는 해가 바뀌었는데 그 해 탭이 없으면 알림
  const remind = today.getFullYear() > maxYear || (today.getFullYear() === maxYear && today.getMonth() === 11 && today.getDate() >= 15);
  return { year, latest, remind, unnamed: tabs.some((t) => !t.named) };
}

export function NewYearSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const L = useLedger();
  const info = nextYearInfo(L.data);
  if (!info) return null;
  return (
    <ConfirmSheet
      visible={visible}
      title={`'${info.year} 지출내역' 탭을 만들까요?`}
      desc={`가장 최근 탭('${info.latest.name}')을 통째로 복사해서 지출 내역과 상품권 사용 내역만 비우고, 1월 고정 항목(관리비·보험·대출 등)을 넣어요. 예상지출 표·메모·서식은 그대로예요.`}
      confirmLabel="만들기"
      onClose={onClose}
      onConfirm={() => L.newYear(info.year)}
    />
  );
}

/** 홈: 연말·새해에 새 연도 탭 만들기 안내 */
export function NewYearCard() {
  const L = useLedger();
  const [open, setOpen] = useState(false);
  const info = nextYearInfo(L.data);
  if (!info?.remind || L.backend?.kind !== 'sheet') return null;
  return (
    <View style={styles.card}>
      <Txt style={{ fontSize: 26 }}>🎍</Txt>
      <View style={{ flex: 1 }}>
        <Txt v="body" weight="700">
          {info.year}년 지출 탭을 만들 때예요
        </Txt>
        <Txt v="label" color={colors.text3}>
          1월 고정 항목까지 넣어 드려요
        </Txt>
      </View>
      <Button title="만들기" size="sm" onPress={() => setOpen(true)} />
      <NewYearSheet visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.bg, borderRadius: radius.lg, padding: 18 },
});
