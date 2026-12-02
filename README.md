# 가계부 (iOS / Android)

Expo(React Native) + TypeScript로 만든 가계부 앱입니다. 데이터는 기기 안의 SQLite에 저장됩니다.

## 기능
- 수입/지출 기록 (금액, 카테고리, 날짜, 메모)
- 월별 이동, 이번 달 수입·지출·잔액 요약
- 날짜별 그룹 내역 + 일별 합계
- 내역을 눌러 수정 / 삭제
- 카테고리별 지출·수입 통계 (비율 막대)

## 휴대폰에 설치 (무료, 개인용)
https://jehun8433.github.io/budget-app/ 를 휴대폰에서 열고
- 아이폰: 사파리 → 공유 버튼 → **홈 화면에 추가**
- 안드로이드: 크롬 → 메뉴(⋮) → **홈 화면에 추가 / 앱 설치**

`main`에 커밋이 올라가면 GitHub Actions가 자동으로 새 버전을 배포합니다.
데이터는 그 기기 안에만 저장됩니다.

## 개발용 실행
```bash
npm install
npx expo start
```
휴대폰에 **Expo Go** 앱을 설치하고 터미널의 QR 코드를 스캔하면 바로 실행됩니다.
(iOS 시뮬레이터는 Mac+Xcode, Android 에뮬레이터는 Android Studio 필요)

## 스토어 배포용 빌드
```bash
npm install -g eas-cli
eas build --platform all
```
`app.json`의 `ios.bundleIdentifier`, `android.package`(현재 `com.example.budgetapp`)를 본인 값으로 바꾸세요.

## 구조
```
App.tsx                         메인 화면(요약·내역·통계 탭)
src/db.ts                       SQLite 저장소
src/types.ts                    타입 & 카테고리 목록
src/components/TransactionForm  입력/수정 모달
src/components/StatsView        카테고리별 통계
```
