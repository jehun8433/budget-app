import { Redirect, useLocalSearchParams } from 'expo-router';
import EntryEditor from '../../components/EntryEditor';
import { findRow, useLedger } from '../../state/ledger';

export default function RowRoute() {
  const { row } = useLocalSearchParams<{ row: string }>();
  const { data } = useLedger();
  const r = findRow(data, Number(row));
  if (!data || !r) return <Redirect href="/" />;
  return <EntryEditor key={`${r.row}-${r.memo}-${r.amount}`} row={r} />;
}
