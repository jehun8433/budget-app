# 가계부 (구글시트 연동)

쓰고 있는 구글시트 가계부(`월 | 대분류 | 소분류 | 내용 | 금액 | 결제일자 | 결제자 | 결제수단`)에
휴대폰으로 쉽게 입력하는 앱입니다. 같은 시트를 연결하면 여러 사람이 함께 쓸 수 있어요.

## 휴대폰에 설치 (무료, 개인용)
https://jehun8433.github.io/budget-app/ 를 휴대폰에서 열고
- 아이폰: 사파리 → 공유 버튼 → **홈 화면에 추가**
- 안드로이드: 크롬 → 메뉴(⋮) → **홈 화면에 추가 / 앱 설치**

처음 열면 나오는 안내대로 시트에 연결 코드(`sheet/Code.gs`)를 붙여넣고 배포 주소를 입력하면 됩니다.
이 코드는 실제 기능(`sheet-logic.js`)을 앱 주소에서 받아 실행하므로, 앱이 업데이트되면 시트 쪽도 10분 안에 자동으로 바뀝니다.
(`@OnlyCurrentDoc`로 이 시트 파일에만 접근합니다)
같이 쓰는 사람은 설정 → **같이 쓰는 사람 초대** 링크만 열면 바로 연결됩니다.

## 시트에 들어가는 규칙
- 맨 위(최신) 달 묶음에 들어갑니다. 새 달 첫 입력 때는 지난달 항목 구성을 복사해 새 달 줄을 자동으로 만듭니다.
- 같은 소분류에 **금액이 빈 줄**이 있으면 그 줄을 채웁니다.
- 같은 소분류·결제자·결제수단 줄이 이미 있으면 **합칩니다**: `자담치킨(22)+피자(25)`, 금액 합산.
- 없으면 같은 소분류 바로 아래에 새 줄을 추가합니다.
- 지출 표의 열(K~R)만 밀고 당기므로, 같은 행에 있는 다른 표는 건드리지 않습니다.
- 색칠·서식은 그대로 둡니다.

## 구조
```
src/app/              화면 (Expo Router)
  (tabs)/index.tsx      홈: 이번 달 요약 · 채워야 할 항목 · 최근 내역
  (tabs)/history.tsx    내역: 날짜별 / 채워야 할 항목
  (tabs)/stats.tsx      통계: 월별 추이 · 분류/결제자/결제수단별
  (tabs)/settings.tsx   설정
  entry.tsx             지출 입력 (키패드 → 상세)
  row/[row].tsx         빈칸 채우기 / 내역 수정
src/ui/               디자인 요소 (글자, 버튼, 목록 줄, 키패드, 달력, 선택창 …)
src/state/ledger.tsx  앱 전체 상태 (연결, 데이터, 저장)
src/components/       연결 안내, PIN, 시트 코드 안내, 달 선택
sheet/core.js         시트 규칙 로직 (Apps Script와 체험 모드가 공유)
sheet/main.js         Apps Script 연결부 (PIN 확인, 앱설정 탭)
sheet/loader.js       시트에 한 번만 붙여넣는 불러오기 코드 → sheet/Code.gs
sheet/sheet-logic.js  core+main 합본. GitHub Pages에 올라가고, 시트가 10분마다 최신판을 받아 실행
tests/                가짜 구글시트에서 실제 시트 코드를 돌리는 테스트 (npm test, 배포 전 자동 실행)
```

## 개발
```bash
npm install
npm run gs          # sheet/Code.gs 다시 만들기
npm run preview     # dist/ 에 웹앱 빌드 (SEED=1 이면 체험 모드로 시작)
npx expo start      # 개발 서버
```
`main`에 푸시하면 GitHub Actions가 GitHub Pages로 배포합니다.
