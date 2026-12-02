#!/usr/bin/env bash
# 웹 빌드: dist/ 에 홈 화면용 웹앱(PWA) 생성
#   EXPO_BASE_URL=/budget-app bash scripts/build-preview.sh  → GitHub Pages 배포용
#   SEED=1 bash scripts/build-preview.sh                     → 예시 데이터로 시작하는 미리보기 (상대 경로)
set -e
cd "$(dirname "$0")/.."
node scripts/build-gs.cjs
BASE="${EXPO_BASE_URL:-}"
P="${BASE:+$BASE/}"   # 자산 경로 앞부분: '/budget-app/' 또는 '' (상대 경로)
rm -rf dist
EXPO_OFFLINE=1 EXPO_BASE_URL="$BASE" EXPO_PUBLIC_SEED="${SEED:-0}" npx expo export --platform web --clear
mv dist/_expo/static/js/web/entry-*.js dist/app.js
rm -rf dist/_expo dist/metadata.json
# 번들 안의 자산 경로(아이콘 글꼴 등)
# 상대 경로 빌드는 처음 연 페이지 위치(__AB) 기준으로 자산을 찾음 (라우터가 주소를 바꿔도 안전)
if [ -z "$BASE" ]; then sed -i 's#"/assets/#(globalThis.__AB||"")+"assets/#g' dist/app.js; fi
mkdir -p dist/fonts
cp web/fonts/*.woff2 dist/fonts/
cp sheet/sheet-logic.js dist/
cp web/manifest.webmanifest web/sw.js web/icon-192.png web/icon-512.png web/apple-touch-icon.png dist/
sed "s#%P%#${P}#g" web/head.html > dist/head.tmp
sed -i "s#src=\"${BASE}/_expo/static/js/web/entry-[a-f0-9]*\.js\"#src=\"${P}app.js\"#; s#href=\"${BASE}/favicon.ico\"#href=\"${P}favicon.ico\"#; s#<html lang=\"en\">#<html lang=\"ko\">#" dist/index.html
sed -i 's#content="width=device-width, initial-scale=1, shrink-to-fit=no"#content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"#' dist/index.html
sed -i '/<\/head>/e cat dist/head.tmp' dist/index.html
rm dist/head.tmp
# GitHub Pages: 없는 경로(예: /budget-app/history)로 바로 들어와도 앱이 뜨게
if [ -n "$BASE" ]; then cp dist/index.html dist/404.html; fi
grep -q "${P}app.js" dist/index.html || { echo "app.js 경로 치환 실패"; exit 1; }
