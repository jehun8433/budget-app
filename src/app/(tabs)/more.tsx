import { useState, type ReactNode } from 'react';
import { ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import ListRow from '../../ui/ListRow';
import Sheet from '../../ui/Sheet';
import Chips from '../../ui/Chips';
import Button from '../../ui/Button';
import Txt from '../../ui/Txt';
import ScriptGuide from '../../components/ScriptGuide';
import InstallSheet from '../../components/InstallSheet';
import { NewYearSheet, nextYearInfo } from '../../components/NewYear';
import { installEnv, promptInstall, type InstallEnv } from '../../install';
import { useLedger } from '../../state/ledger';
import { APP_URL, inviteLink } from '../../config';
import { colors, radius } from '../../theme';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Txt v="label" weight="600" color={colors.text3} style={{ paddingHorizontal: 20, marginBottom: 2 }}>
        {title}
      </Txt>
      <View style={styles.group}>{children}</View>
    </View>
  );
}

type SheetKind = 'me' | 'guide' | 'forget' | 'disconnect' | 'install' | 'newyear' | null | 'timing';

export default function More() {
  const L = useLedger();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [env, setEnv] = useState<InstallEnv>(() => installEnv());

  const install = async () => {
    if (env === 'android-prompt') {
      const ok = await promptInstall().catch(() => false);
      if (ok) L.showToast('홈 화면에 설치했어요 🎉');
      setEnv(installEnv());
      return;
    }
    setSheet('install');
  };
  const isSheet = L.config.mode === 'sheet';
  const link = isSheet ? inviteLink(L.config.url) : '';

  const share = async () => {
    try {
      await Share.share({ message: `우리 가계부 앱이에요. 링크를 열고 '홈 화면에 추가'해 주세요!\n${link}` });
    } catch {
      await Clipboard.setStringAsync(link);
      L.showToast('초대 링크를 복사했어요');
    }
  };

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Txt v="title" style={{ paddingHorizontal: 20, marginBottom: 8 }}>
          전체
        </Txt>

        <Group title="가계 관리">
          <ListRow left={<Txt style={{ fontSize: 22 }}>🎯</Txt>} title="예산" sub="분류별 한 달 예산과 쓴 돈" chevron onPress={() => router.push('/budget')} />
          <ListRow left={<Txt style={{ fontSize: 22 }}>💳</Txt>} title="지갑" sub="상품권·지역화폐 잔액과 사용 기록" chevron onPress={() => router.push('/wallet')} />
          <ListRow left={<Txt style={{ fontSize: 22 }}>🧮</Txt>} title="월말 정산" sub="급여 − 공동지출 − 용돈·저축 = 토스 이체" chevron onPress={() => router.push('/settle')} />
          <ListRow left={<Txt style={{ fontSize: 22 }}>💐</Txt>} title="경조사" sub="주고받은 축의금·선물, 부모님 용돈" chevron onPress={() => router.push('/events')} />
          <ListRow left={<Txt style={{ fontSize: 22 }}>📈</Txt>} title="자금 흐름" sub="월별 수입·지출, 총자금 추이, 자산 구성" chevron onPress={() => router.push('/report')} />
          <ListRow left={<Txt style={{ fontSize: 22 }}>📊</Txt>} title="통계" sub="월별 추이 · 분류별 지출" chevron onPress={() => router.push('/stats')} />
          <ListRow left={<Txt style={{ fontSize: 22 }}>🏷️</Txt>} title="가격표 비교" sub="행사·묶음을 실제 단가로 · 여러 개 찍어 비교" chevron onPress={() => router.push('/price')} />
          <ListRow left={<Txt style={{ fontSize: 22 }}>🧾</Txt>} title="영수증 인식" sub="영수증·결제 알림·가격표 사진 읽기 · AI 키 등록" chevron onPress={() => router.push('/ocr')} />
        </Group>

        {env !== 'native' && (
          <Group title="앱">
            {env === 'installed' ? (
              <ListRow title="홈 화면 앱" sub="홈 화면 아이콘으로 실행 중이에요" rightText="설치됨 ✓" rightColor={colors.green} />
            ) : (
              <ListRow
                title="홈 화면에 앱 추가"
                sub={env === 'android-prompt' ? '눌러서 바로 설치해요' : env === 'inapp' ? '지금 브라우저에서는 추가할 수 없어요' : '앱처럼 아이콘으로 열 수 있어요'}
                rightText={env === 'android-prompt' ? '설치' : '방법 보기'}
                rightColor={colors.primary}
                onPress={install}
              />
            )}
          </Group>
        )}

        <Group title="분류 · 결제">
          <ListRow title="분류 관리" sub={`대분류 ${L.data?.categories.length ?? 0}개`} chevron onPress={() => router.push('/manage/categories')} />
          <ListRow title="결제수단 관리" sub={(L.data?.methods ?? []).slice(0, 4).join(', ')} chevron onPress={() => router.push('/manage/methods')} />
          <ListRow title="결제자 관리" sub={(L.data?.payers ?? []).join(', ')} chevron onPress={() => router.push('/manage/payers')} />
        </Group>

        <Group title="나">
          <ListRow title="이 휴대폰 사용자" sub="입력할 때 결제자로 먼저 골라져요" rightText={L.config.me || '선택 안 함'} rightColor={colors.text3} chevron onPress={() => setSheet('me')} />
        </Group>

        {isSheet && (
          <Group title="함께 쓰기">
            <ListRow title="초대 링크 보내기" sub="PIN은 따로 말로 알려 주세요" chevron onPress={share} />
            <ListRow
              title="초대 링크 복사"
              chevron
              onPress={async () => {
                await Clipboard.setStringAsync(link);
                L.showToast('초대 링크를 복사했어요');
              }}
            />
          </Group>
        )}

        {isSheet && (
          <Group title="보안">
            <ListRow title="이 휴대폰에서 PIN 지우기" sub="휴대폰을 빌려줄 때 써 주세요" chevron onPress={() => setSheet('forget')} />
            <ListRow
              title="시트 코드"
              sub={L.data?.autoUpdate ? '새 기능이 자동으로 반영돼요' : '자동 업데이트판으로 바꾸면 다시 안 바꿔도 돼요'}
              rightText={L.data?.autoUpdate ? '자동 업데이트 ✓' : '바꾸기'}
              rightColor={L.data?.autoUpdate ? colors.green : colors.primary}
              onPress={() => setSheet('guide')}
            />
          </Group>
        )}

        {!!L.data?.ledgerTabs?.length && (
          <Group title="지출 탭 (연도별)">
            <ListRow
              title="쓰고 있는 지출 탭"
              sub={
                L.data.ledgerTabs.map((t) => t.name).join(' · ') +
                (nextYearInfo(L.data)?.unnamed ? ' · 탭 이름에 연도를 넣으면(예: 2026 지출내역) 더 정확해요' : '')
              }
            />
            <ListRow title="새 연도 지출 만들기" sub="최근 탭을 복사해 내역만 비우고 1월 고정 항목을 넣어요" rightText={`${nextYearInfo(L.data)?.year}년`} rightColor={colors.primary} onPress={() => setSheet('newyear')} />
          </Group>
        )}

        <Group title="연결">
          <ListRow
            title="연결 상태"
            sub={isSheet && L.data?.sheetName ? `'${L.data.sheetName}' 탭을 쓰고 있어요` : undefined}
            rightText={isSheet ? '구글시트 연결됨' : '체험 모드'}
            rightColor={isSheet ? colors.green : colors.orange}
          />
          <ListRow title={isSheet ? '다른 시트 연결하기' : '내 구글시트 연결하기'} chevron onPress={() => router.push('/setup')} />
          <ListRow title="새로고침" sub="상대방이 입력한 내역 불러오기" chevron onPress={L.refresh} />
          {isSheet && !!L.data?.timing?.total && (
            <ListRow
              title="불러오기 속도"
              sub="어디서 시간이 걸리는지 보기"
              rightText={`${(L.data.timing.total / 1000).toFixed(1)}초`}
              rightColor={colors.text3}
              chevron
              onPress={() => setSheet('timing')}
            />
          )}
          <ListRow title="연결 해제" titleColor={colors.red} onPress={() => setSheet('disconnect')} />
        </Group>

        <Txt v="caption" color={colors.text4} align="center" style={{ marginTop: 8 }}>
          가계부 · 구글시트 연동
        </Txt>
      </ScrollView>

      <InstallSheet env={env} visible={sheet === 'install'} copyUrl={link || APP_URL} onClose={() => setSheet(null)} onCopied={() => L.showToast('주소를 복사했어요. 사파리나 크롬에 붙여넣어 주세요')} />

      <NewYearSheet visible={sheet === 'newyear'} onClose={() => setSheet(null)} />

      <Sheet visible={sheet === 'me'} onClose={() => setSheet(null)} title="이 휴대폰은 누가 쓰나요?">
        <Chips
          items={L.data?.payers ?? []}
          value={L.config.me}
          onChange={async (me) => {
            await L.setMe(me);
            setSheet(null);
          }}
        />
        <View style={{ height: 12 }} />
      </Sheet>

      <Sheet visible={sheet === 'guide'} onClose={() => setSheet(null)} title="시트 코드 업데이트">
        <ScrollView style={{ maxHeight: 520 }}>
          <Txt v="label" color={colors.text2} style={{ marginBottom: 12 }}>
            {L.data?.autoUpdate ? '이미 자동 업데이트판이라 다시 바꿀 필요 없어요. PIN을 바꾸려면 2번의 스크립트 속성 값만 고치면 돼요.' : '아래대로 한 번만 바꾸면 앞으로 새 기능이 자동으로 반영돼요. PIN을 바꾸려면 2번의 스크립트 속성 값만 고치면 돼요.'}
          </Txt>
          <View style={{ backgroundColor: colors.bgGray, borderRadius: radius.lg, padding: 10 }}>
            <ScriptGuide />
          </View>
        </ScrollView>
      </Sheet>

      <Sheet visible={sheet === 'forget'} onClose={() => setSheet(null)} title="PIN을 지울까요?">
        <Txt v="body" color={colors.text2} style={{ marginBottom: 20 }}>
          다음에 앱을 열면 PIN을 다시 물어봐요.
        </Txt>
        <View style={styles.btnRow}>
          <Button title="취소" kind="secondary" onPress={() => setSheet(null)} style={{ flex: 1 }} />
          <Button
            title="지우기"
            onPress={async () => {
              setSheet(null);
              await L.forgetPin();
            }}
            style={{ flex: 1 }}
          />
        </View>
      </Sheet>

      <Sheet visible={sheet === 'timing'} onClose={() => setSheet(null)} title="불러오기 속도">
        {(() => {
          const t = L.data?.timing;
          if (!t?.total) return null;
          const sec = (ms: number) => `${(ms / 1000).toFixed(1)}초`;
          const lines: [string, number][] = [
            ['시트 쪽 처리 (전체)', t.server],
            ...t.steps.map(([k, v]) => ['   · ' + k, v] as [string, number]),
            ['오가는 시간 (구글 서버 깨우기·코드 불러오기 등)', Math.max(0, (t.wait ?? 0) - t.server)],
            [`받기 (${Math.round((t.bytes ?? 0) / 1024)}KB)`, t.download ?? 0],
          ];
          return (
            <View style={{ gap: 6 }}>
              <Txt v="title">{sec(t.total)}</Txt>
              {lines.map(([k, v]) => (
                <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <Txt v="label" color={k.startsWith('   ') ? colors.text3 : colors.text2} style={{ flex: 1 }}>
                    {k}
                  </Txt>
                  <Txt v="label" weight="600">
                    {sec(v)}
                  </Txt>
                </View>
              ))}
              <Txt v="caption" color={colors.text3} style={{ marginTop: 10 }}>
                {`마지막으로 불러온 때: ${t.at ? new Date(t.at).toLocaleTimeString('ko-KR') : '-'}\n이 화면을 캡처해서 보내 주시면 느린 곳을 고칠게요.`}
              </Txt>
            </View>
          );
        })()}
      </Sheet>

      <Sheet visible={sheet === 'disconnect'} onClose={() => setSheet(null)} title="연결을 해제할까요?">
        <Txt v="body" color={colors.text2} style={{ marginBottom: 20 }}>
          구글시트의 내용은 그대로 남아 있어요. 다시 연결하려면 시트 주소와 PIN이 필요해요.
        </Txt>
        <View style={styles.btnRow}>
          <Button title="취소" kind="secondary" onPress={() => setSheet(null)} style={{ flex: 1 }} />
          <Button
            title="해제"
            kind="danger"
            onPress={async () => {
              setSheet(null);
              await L.disconnect();
            }}
            style={{ flex: 1 }}
          />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { paddingTop: 16, paddingBottom: 40, gap: 20, maxWidth: 640, width: '100%', alignSelf: 'center' },
  group: { backgroundColor: colors.bg, marginHorizontal: 16, borderRadius: radius.lg, paddingVertical: 6, overflow: 'hidden' },
  btnRow: { flexDirection: 'row', gap: 8 },
});
