import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Txt from '../ui/Txt';
import Pressy from '../ui/Pressy';
import Sheet from '../ui/Sheet';
import type { OcrResponse } from '../types';
import { formatWon } from '../utils';
import { colors, radius } from '../theme';

/** 영수증 읽는 중 */
export function ReceiptReading({ visible }: { visible: boolean }) {
  return (
    <Sheet visible={visible} onClose={() => {}} title="영수증 읽는 중이에요">
      <View style={{ alignItems: 'center', gap: 14, paddingVertical: 16 }}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Txt v="body" color={colors.text2} align="center">
          {'AI 두 개가 따로 읽고 서로 맞춰 보고 있어요\n보통 몇 초, 무료 모델로 넘어가면 30초까지 걸려요'}
        </Txt>
      </View>
    </Sheet>
  );
}

const modelName = (id: string) =>
  id.startsWith('claude-haiku-5-5') ? 'Claude Haiku 5.5' + id.slice(16) : id.startsWith('claude-opus-5-5') ? 'Claude Opus 5.5 (판정)' + id.slice(15) : id;

type Field = { label: string; value: string; check: boolean };

/** 읽은 결과 요약 + 확인이 필요한 칸 표시 */
export function ReceiptCard({ ocr, onPickCategory }: { ocr: OcrResponse; onPickCategory: (major: string, minor: string) => void }) {
  const [open, setOpen] = useState(false);
  const m = ocr.merged;
  const fields: Field[] = [
    { label: '금액', value: m.total ? formatWon(m.total) : '못 읽었어요', check: !!m.check.total || !m.total },
    { label: '날짜', value: m.date ?? '못 읽었어요 (오늘로 둘게요)', check: !!m.check.date || !m.date },
    { label: '분류', value: m.minor ? `${m.major} › ${m.minor}` : '못 골랐어요', check: !!m.check.category || !m.minor },
    { label: '결제수단', value: m.method || '못 골랐어요', check: !!m.check.method || !m.method },
  ];
  const checks = fields.filter((f) => f.check).length;
  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Txt style={{ fontSize: 18 }}>🧾</Txt>
        <Txt v="body" weight="700" style={{ flex: 1 }}>
          {m.store || '영수증'}에서 읽었어요
        </Txt>
        <Txt v="caption" weight="700" color={checks ? colors.orange : colors.green}>
          {checks ? `${checks}칸 확인 필요` : 'AI 결과 일치'}
        </Txt>
      </View>
      <View style={{ marginTop: 10, gap: 6 }}>
        {fields.map((f) => (
          <View key={f.label} style={styles.row}>
            <Ionicons name={f.check ? 'alert-circle' : 'checkmark-circle'} size={16} color={f.check ? colors.orange : colors.green} />
            <Txt v="label" color={colors.text3} style={{ width: 56 }}>
              {f.label}
            </Txt>
            <Txt v="label" weight="600" color={f.check ? colors.orange : colors.text} style={{ flex: 1 }} numberOfLines={1}>
              {f.value}
            </Txt>
          </View>
        ))}
      </View>
      {m.candidates.length > 1 && (
        <View style={{ marginTop: 10, gap: 6 }}>
          <Txt v="caption" color={colors.text3}>
            AI마다 분류가 달랐어요. 맞는 걸 골라 주세요
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {m.candidates.map((c) => (
              <Pressy key={c.major + c.minor} onPress={() => onPickCategory(c.major, c.minor)} style={styles.chip} scale={0.96}>
                <Txt v="caption" weight="600" color={colors.primary}>
                  {c.major} › {c.minor}
                </Txt>
              </Pressy>
            ))}
          </View>
        </View>
      )}
      {ocr.engine === 'free-fallback' && (
        <Txt v="caption" color={colors.orange} style={{ marginTop: 8 }}>
          Claude를 쓰지 못해서 무료 모델로 읽었어요 ({ocr.results.find((r) => r.provider === 'claude')?.error})
        </Txt>
      )}
      {checks > 0 && (
        <Txt v="caption" color={colors.text3} style={{ marginTop: 8 }}>
          주황색 칸은 아래에서 한 번 더 확인해 주세요
        </Txt>
      )}
      <Pressy onPress={() => setOpen((o) => !o)} hitSlop={8} style={{ marginTop: 10 }}>
        <Txt v="caption" weight="600" color={colors.text3}>
          AI별 결과 {open ? '접기 ▴' : '보기 ▾'}
        </Txt>
      </Pressy>
      {open && (
        <View style={{ marginTop: 8, gap: 8 }}>
          {ocr.results.map((r, i) => (
            <View key={r.model + i} style={styles.model}>
              <Txt v="caption" weight="700" numberOfLines={1}>
                {modelName(r.model)}
                {r.ms ? `  ·  ${(r.ms / 1000).toFixed(1)}초` : ''}
              </Txt>
              {r.ok && r.value ? (
                <Txt v="caption" color={colors.text2}>
                  {[r.value.store, r.value.date ?? '날짜 ?', r.value.total ? formatWon(r.value.total) : '금액 ?', r.value.minor ? `${r.value.major}›${r.value.minor}` : '', r.value.method]
                    .filter(Boolean)
                    .join(' · ')}
                  {r.value.items.length ? `\n품목: ${r.value.items.map((it) => it.name + (it.amount ? ` ${it.amount.toLocaleString('ko-KR')}` : '')).join(', ')}` : ''}
                </Txt>
              ) : (
                <Txt v="caption" color={colors.red}>
                  실패: {r.error}
                </Txt>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12, backgroundColor: colors.bgGray, borderRadius: radius.md, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { backgroundColor: colors.primarySoft, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  model: { backgroundColor: colors.bg, borderRadius: radius.sm, padding: 10, gap: 2 },
  failModel: { backgroundColor: colors.bgGray, borderRadius: radius.sm, padding: 10, gap: 2 },
  failBtn: { flex: 1, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});

/** 모든 AI가 실패했을 때: 모델별 이유를 그대로 보여 줌 (캡처해서 보내기 좋게) */
export function ReceiptFail({ ocr, onClose, onSettings }: { ocr: OcrResponse | null; onClose: () => void; onSettings: () => void }) {
  return (
    <Sheet visible={!!ocr} onClose={onClose} title="영수증을 읽지 못했어요">
      <View style={{ gap: 8 }}>
        {(ocr?.results ?? []).length === 0 && (
          <Txt v="body" color={colors.text2}>
            쓸 수 있는 모델이 없어요. 영수증 인식 설정에서 키를 확인해 주세요.
          </Txt>
        )}
        {(ocr?.results ?? []).map((r, i) => (
          <View key={r.model + i} style={styles.failModel}>
            <Txt v="caption" weight="700" numberOfLines={1}>
              {modelName(r.model)}
              {r.ms ? `  ·  ${(r.ms / 1000).toFixed(1)}초` : ''}
            </Txt>
            <Txt v="caption" color={colors.red}>
              {r.error}
            </Txt>
          </View>
        ))}
        <Txt v="caption" color={colors.text3}>
          이 화면을 캡처해서 보내 주시면 원인을 찾을 수 있어요. 그동안은 금액을 직접 입력해 주세요.
        </Txt>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <Pressy onPress={onSettings} style={[styles.failBtn, { backgroundColor: colors.fill }]} scale={0.97}>
            <Txt v="label" weight="700">
              설정 보기
            </Txt>
          </Pressy>
          <Pressy onPress={onClose} style={[styles.failBtn, { backgroundColor: colors.primary }]} scale={0.97}>
            <Txt v="label" weight="700" color="#fff">
              직접 입력
            </Txt>
          </Pressy>
        </View>
      </View>
    </Sheet>
  );
}
