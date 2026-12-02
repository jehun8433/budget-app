import { useState } from 'react';
import { View } from 'react-native';
import Sheet from '../ui/Sheet';
import Txt from '../ui/Txt';
import Chips from '../ui/Chips';
import Button from '../ui/Button';
import type { Wallet } from '../wallet';
import { formatWon } from '../utils';
import { colors } from '../theme';

interface Props {
  wallet: Wallet | null;
  amount: number;
  verb?: string; // '빼기' / '더하기'
  onClose: () => void;
  /** col: 바꿀 사람 칸, null이면 기록만 */
  onDecide: (col: number | null) => Promise<void>;
}

/** "○○ 잔액에서도 뺄까요?" — 저장 전에 물어보기 */
export default function DeductSheet({ wallet, amount, verb = '빼기', onClose, onDecide }: Props) {
  return (
    <Sheet visible={!!wallet} onClose={onClose} title={wallet ? `${wallet.label} 잔액에서도 ${verb === '빼기' ? '뺄까요' : '더할까요'}?` : ''}>
      {wallet && <Body key={wallet.item.row} wallet={wallet} amount={amount} verb={verb} onDecide={onDecide} onClose={onClose} />}
    </Sheet>
  );
}

function Body({ wallet, amount, verb, onDecide, onClose }: Required<Omit<Props, 'wallet'>> & { wallet: Wallet }) {
  const usable = wallet.balances.filter((b) => b.editable);
  // 기본: 잔액이 있는 사람 (빼기) / 첫 사람 (더하기)
  const first = (verb === '빼기' ? [...usable].sort((a, b) => b.value - a.value)[0] : usable[0]) ?? null;
  const [person, setPerson] = useState(first?.person ?? '');
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState('');
  const pick = usable.find((b) => b.person === person) ?? null;

  const go = async (yes: boolean) => {
    setBusy(yes ? 'yes' : 'no');
    setError('');
    try {
      await onDecide(yes && pick ? pick.col : null);
      onClose();
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <Txt v="body" color={colors.text2}>
        자금현황 탭의 잔액 칸 수식 뒤에 {verb === '빼기' ? '-' : '+'}
        {amount.toLocaleString('ko-KR')}을 덧붙여요.
      </Txt>
      {usable.length > 1 && (
        <View style={{ gap: 8 }}>
          <Txt v="label" weight="600" color={colors.text2}>
            누구 잔액에서?
          </Txt>
          <Chips items={usable.map((b) => b.person)} value={person} onChange={setPerson} />
        </View>
      )}
      {pick && (
        <Txt v="label" color={colors.text3} num>
          {pick.person} 잔액 {formatWon(pick.value)} → {formatWon(pick.value + (verb === '빼기' ? -amount : amount))}
          {verb === '빼기' && pick.value < amount ? '  (잔액보다 많아요)' : ''}
        </Txt>
      )}
      {!usable.length && (
        <Txt v="label" color={colors.orange}>
          이 지갑의 잔액 칸은 다른 칸을 참조하는 수식이라 앱에서 바꿀 수 없어요.
        </Txt>
      )}
      {!!error && (
        <Txt v="label" color={colors.red}>
          {error}
        </Txt>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="기록만 저장" kind="secondary" onPress={() => go(false)} loading={busy === 'no'} disabled={!!busy} style={{ flex: 1 }} />
        <Button title={`${verb === '빼기' ? '빼고' : '더하고'} 저장`} onPress={() => go(true)} loading={busy === 'yes'} disabled={!!busy || !pick} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
