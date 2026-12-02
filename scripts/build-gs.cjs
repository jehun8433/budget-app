// sheet/core.js + sheet/main.js → sheet/Code.gs (구글 Apps Script에 붙여넣을 코드)
// 앱의 "코드 복사" 버튼용으로 src/generated/appsScript.ts 도 생성
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const header = '// 가계부 앱 ↔ 구글시트 연결 코드 (https://github.com/jehun8433/budget-app)\n// 이 파일 전체를 Apps Script 편집기에 붙여넣으세요.\n\n';
const code = header + fs.readFileSync(path.join(root, 'sheet/core.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'sheet/main.js'), 'utf8');
fs.writeFileSync(path.join(root, 'sheet/Code.gs'), code);
fs.writeFileSync(path.join(root, 'src/generated/appsScript.ts'), '// 자동 생성 파일 (scripts/build-gs.cjs). 직접 수정하지 마세요.\nexport default ' + JSON.stringify(code) + ';\n');
console.log('sheet/Code.gs', code.length, 'chars');
