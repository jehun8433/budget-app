import { Redirect } from 'expo-router';
import EntryEditor from '../components/EntryEditor';
import { useLedger } from '../state/ledger';

export default function EntryRoute() {
  const { data } = useLedger();
  if (!data) return <Redirect href="/" />;
  return <EntryEditor row={null} />;
}
