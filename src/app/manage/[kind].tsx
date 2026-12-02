import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import Txt from '../../ui/Txt';
import Pressy from '../../ui/Pressy';
import Button from '../../ui/Button';
import CategoryIcon from '../../ui/CategoryIcon';
import InputSheet, { type Field } from '../../ui/InputSheet';
import ConfirmSheet from '../../components/ConfirmSheet';
import ScriptGuide from '../../components/ScriptGuide';
import { useLedger } from '../../state/ledger';
import type { ListKind, SettingsChange } from '../../types';
import { colors, radius } from '../../theme';

const TITLES: Record<string, { kind: ListKind; title: string; desc: string; noun: string }> = {
  categories: { kind: 'category', title: '분류 관리', desc: '입력할 때 고르는 대분류·소분류예요', noun: '분류' },
  payers: { kind: 'payer', title: '결제자 관리', desc: '같이 쓰는 사람 이름이에요', noun: '결제자' },
  methods: { kind: 'method', title: '결제수단 관리', desc: '카드·계좌·페이 이름이에요', noun: '결제수단' },
};

type Pending =
  | { type: 'add'; title: string; fields: Field[]; make: (v: Record<string, string>) => SettingsChange }
  | { type: 'remove'; title: string; desc: string; change: SettingsChange }
  | null;

export default function Manage() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const L = useLedger();
  const [pending, setPending] = useState<Pending>(null);
  const info = TITLES[kind ?? ''];
  if (!info || !L.data) return <Redirect href="/settings" />;
  const data = L.data;

  const back = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  const keep = '지난 내역은 시트에 그대로 남아요.';

  let body: React.ReactNode;
  if (info.kind === 'category') {
    body = (
      <View style={{ gap: 12 }}>
        {data.categories.map((c) => (
          <View key={c.major} style={styles.card}>
            <View style={styles.majorRow}>
              <CategoryIcon major={c.major} size={36} />
              <Txt v="subhead" weight="700" style={{ flex: 1 }}>
                {c.major}
              </Txt>
              <Pressy
                hitSlop={8}
                onPress={() =>
                  setPending({
                    type: 'remove',
                    title: `'${c.major}'을(를) 뺄까요?`,
                    desc: `소분류 ${c.minors.length}개도 함께 빠져요. ${keep}`,
                    change: { op: 'remove', kind: 'category', major: c.major },
                  })
                }
              >
                <Ionicons name="trash-outline" size={20} color={colors.text4} />
              </Pressy>
            </View>
            <View style={styles.chips}>
              {c.minors.map((m) => (
                <Pressy
                  key={m}
                  style={styles.chip}
                  onPress={() =>
                    setPending({
                      type: 'remove',
                      title: `'${c.major} › ${m}'을(를) 뺄까요?`,
                      desc: keep,
                      change: { op: 'remove', kind: 'category', major: c.major, minor: m },
                    })
                  }
                >
                  <Txt v="label" color={colors.text2}>
                    {m}
                  </Txt>
                  <Ionicons name="close" size={14} color={colors.text4} />
                </Pressy>
              ))}
              <Pressy
                style={[styles.chip, styles.addChip]}
                onPress={() =>
                  setPending({
                    type: 'add',
                    title: `'${c.major}'에 소분류 추가`,
                    fields: [{ key: 'minor', label: '소분류', placeholder: '예: 간식' }],
                    make: (v) => ({ op: 'add', kind: 'category', major: c.major, minor: v.minor }),
                  })
                }
              >
                <Ionicons name="add" size={16} color={colors.primary} />
                <Txt v="label" weight="600" color={colors.primary}>
                  추가
                </Txt>
              </Pressy>
            </View>
          </View>
        ))}
      </View>
    );
  } else {
    const list = info.kind === 'payer' ? data.payers : data.methods;
    body = (
      <View style={styles.card}>
        {list.length === 0 && (
          <Txt v="label" color={colors.text3} align="center" style={{ paddingVertical: 16 }}>
            아직 없어요
          </Txt>
        )}
        {list.map((name, i) => (
          <View key={name} style={[styles.itemRow, i > 0 && styles.itemBorder]}>
            <Txt v="body" weight="600" style={{ flex: 1 }}>
              {name}
              {info.kind === 'payer' && name === L.config.me ? (
                <Txt v="caption" color={colors.primary}>
                  {'  '}이 휴대폰
                </Txt>
              ) : null}
            </Txt>
            <Pressy
              hitSlop={8}
              onPress={() =>
                setPending({ type: 'remove', title: `'${name}'을(를) 뺄까요?`, desc: keep, change: { op: 'remove', kind: info.kind, name } })
              }
            >
              <Ionicons name="remove-circle-outline" size={22} color={colors.text4} />
            </Pressy>
          </View>
        ))}
      </View>
    );
  }

  const addMain = () =>
    setPending(
      info.kind === 'category'
        ? {
            type: 'add',
            title: '대분류 추가',
            fields: [
              { key: 'major', label: '대분류', placeholder: '예: 반려동물' },
              { key: 'minor', label: '첫 소분류', placeholder: '예: 사료', optional: true },
            ],
            make: (v) => ({ op: 'add', kind: 'category', major: v.major, minor: v.minor || undefined }),
          }
        : {
            type: 'add',
            title: `${info.noun} 추가`,
            fields: [{ key: 'name', label: info.noun, placeholder: info.kind === 'payer' ? '예: 엄마' : '예: 카카오페이' }],
            make: (v) => ({ op: 'add', kind: info.kind, name: v.name }),
          },
    );

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressy onPress={back} hitSlop={10} style={{ width: 40 }}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressy>
        <Txt v="subhead" weight="700">
          {info.title}
        </Txt>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Txt v="label" color={colors.text3} style={{ paddingHorizontal: 4 }}>
          {info.desc}. 시트의 &apos;앱설정&apos; 탭에 저장되고, 시트에서 직접 고쳐도 돼요.
        </Txt>
        {!data.managed ? (
          <View style={styles.card}>
            <Txt v="subhead" weight="700">
              시트 코드 업데이트가 필요해요
            </Txt>
            <Txt v="label" color={colors.text2} style={{ marginTop: 6, marginBottom: 14 }}>
              새 코드로 바꾸면 시트에 &apos;앱설정&apos; 탭이 자동으로 생기고, 여기서 목록을 고칠 수 있어요. 지금은 시트에 적힌 값으로 목록을 보여 주고 있어요.
            </Txt>
            <ScriptGuide />
          </View>
        ) : (
          body
        )}
      </ScrollView>
      {data.managed && (
        <View style={styles.bottom}>
          <Button title={info.kind === 'category' ? '대분류 추가' : `${info.noun} 추가`} onPress={addMain} />
        </View>
      )}

      <InputSheet
        visible={pending?.type === 'add'}
        title={pending?.type === 'add' ? pending.title : ''}
        fields={pending?.type === 'add' ? pending.fields : []}
        onClose={() => setPending(null)}
        onSubmit={async (v) => {
          if (pending?.type === 'add') await L.changeSettings(pending.make(v));
        }}
      />
      <ConfirmSheet
        visible={pending?.type === 'remove'}
        title={pending?.type === 'remove' ? pending.title : ''}
        desc={pending?.type === 'remove' ? pending.desc : ''}
        confirmLabel="빼기"
        danger
        onClose={() => setPending(null)}
        onConfirm={async () => {
          if (pending?.type === 'remove') await L.changeSettings(pending.change);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 52, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingBottom: 32, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 16 },
  majorRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: colors.fill },
  addChip: { backgroundColor: colors.primarySoft },
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 4 },
  itemBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  bottom: { padding: 16, paddingTop: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
});
