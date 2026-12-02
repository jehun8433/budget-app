// sheet/core.js + sheet/main.js → sheet/sheet-logic.js (GitHub Pages에 올라가는 실제 기능 코드)
// sheet/loader.js → sheet/Code.gs (시트에 한 번만 붙여넣는 불러오기 코드)
// 앱의 "코드 복사" 버튼용으로 src/generated/appsScript.ts 도 생성
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const logic = '// 가계부 시트 기능 코드 (자동 생성: scripts/build-gs.cjs)\n' + read('sheet/core.js') + '\n' + read('sheet/main.js');
const loader = read('sheet/loader.js');
fs.writeFileSync(path.join(root, 'sheet/sheet-logic.js'), logic);
fs.writeFileSync(path.join(root, 'sheet/Code.gs'), loader);
fs.writeFileSync(path.join(root, 'src/generated/appsScript.ts'), '// 자동 생성 파일 (scripts/build-gs.cjs). 직접 수정하지 마세요.\nexport default ' + JSON.stringify(loader) + ';\n');
console.log('sheet-logic.js', logic.length, 'chars / Code.gs', loader.length, 'chars');
