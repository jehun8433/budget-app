#!/usr/bin/env bash
# 웹 빌드: dist/ 에 홈 화면용 웹앱(PWA) 생성
#   SEED=1 bash scripts/build-preview.sh  → 예시 내역이 들어간 미리보기용 빌드
set -e
cd "$(dirname "$0")/.."
node scripts/build-gs.cjs
rm -rf dist
EXPO_OFFLINE=1 EXPO_PUBLIC_SEED="${SEED:-0}" npx expo export --platform web --clear
mv dist/_expo/static/js/web/index-*.js dist/app.js
rm -rf dist/_expo dist/metadata.json
cp web/manifest.webmanifest web/sw.js web/icon-192.png web/icon-512.png web/apple-touch-icon.png dist/
sed -i 's#src="/_expo/static/js/web/index-[a-f0-9]*\.js"#src="app.js"#; s#href="/favicon.ico"#href="favicon.ico"#; s#<html lang="en">#<html lang="ko">#' dist/index.html
sed -i 's#content="width=device-width, initial-scale=1, shrink-to-fit=no"#content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"#' dist/index.html
sed -i '/<\/head>/e cat web/head.html' dist/index.html
