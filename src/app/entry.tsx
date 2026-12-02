import { useState } from 'react';
import { View } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import EntryEditor from '../components/EntryEditor';
import IncomeEditor from '../components/IncomeEditor';
import Segmented from '../ui/Segmented';
import { useLedger } from '../state/ledger';

type Kind = 'expense' | 'income';

export default function EntryRoute() {
  const { data } = useLedger();
  const params = useLocalSearchParams<{ type?: string; method?: string }>();
  const [kind, setKind] = useState<Kind>(params.type === 'income' ? 'income' : 'expense');
  if (!data) return <Redirect href="/" />;
  const switcher = (
    <View style={{ width: 200 }}>
      <Segmented<Kind>
        items={[
          ['expense', '지출'],
          ['income', '수입'],
        ]}
        value={kind}
        onChange={setKind}
      />
    </View>
  );
  return kind === 'income' ? <IncomeEditor key="income" row={null} switcher={switcher} /> : <EntryEditor key="expense" row={null} switcher={switcher} presetMethod={params.method} />;
}
