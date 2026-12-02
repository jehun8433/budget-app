import { Redirect, useLocalSearchParams } from 'expo-router';
import IncomeEditor from '../../components/IncomeEditor';
import { useLedger } from '../../state/ledger';

export default function IncomeRoute() {
  const { row } = useLocalSearchParams<{ row: string }>();
  const { data } = useLedger();
  const r = data?.income?.rows.find((x) => x.row === Number(row));
  if (!data || !r) return <Redirect href="/history" />;
  return <IncomeEditor key={`${r.row}-${r.amount}`} row={r} />;
}
