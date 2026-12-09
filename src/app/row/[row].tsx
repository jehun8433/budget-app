import { useState } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import EntryEditor from '../../components/EntryEditor';
import RowDetail from '../../components/RowDetail';
import { findRow, useLedger } from '../../state/ledger';

export default function RowRoute() {
  const { row, items } = useLocalSearchParams<{ row: string; items?: string }>();
  const { data } = useLedger();
  const [editing, setEditing] = useState(false);
  const r = findRow(data, decodeURIComponent(row ?? ''));
  if (!data || !r) return <Redirect href="/" />;
  const key = `${r.sheet}-${r.row}-${r.memo}-${r.amount}`;
  // 금액이 빈 줄(고정 항목 등)은 바로 금액 넣기, 이미 쓴 내역은 상세 화면부터
  if (r.amount !== null && !editing) return <RowDetail key={key} row={r} autoItems={items === '1'} onEdit={() => setEditing(true)} />;
  return <EntryEditor key={key} row={r} onCancel={r.amount !== null ? () => setEditing(false) : undefined} />;
}
