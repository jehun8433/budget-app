#!/usr/bin/env bash
# 웹 미리보기 빌드: dist/ 에 index.html + app.js 생성 (Claude 링크 미리보기용)
set -e
cd "$(dirname "$0")/.."
rm -rf dist
EXPO_OFFLINE=1 npx expo export --platform web
mv dist/_expo/static/js/web/index-*.js dist/app.js
rm -rf dist/_expo
sed -i 's#src="/_expo/static/js/web/index-[a-f0-9]*\.js"#src="app.js"#; s#href="/favicon.ico"#href="favicon.ico"#; s#<html lang="en">#<html lang="ko">#' dist/index.html
