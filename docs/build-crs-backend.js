// يبني docs/crs-backend.gs من القواعد المشتركة + ملف الخادم، حتى تبقى القواعد واحدة في المتصفح والخادم.
// التشغيل: node docs/build-crs-backend.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const rules = fs.readFileSync(path.join(root, 'crs-rules.js'), 'utf8').replace(/if \(typeof module[^\n]*\n?/, '');
const main = fs.readFileSync(path.join(__dirname, 'crs-backend-main.gs'), 'utf8');
fs.writeFileSync(path.join(__dirname, 'crs-backend.gs'), '/* ملف مولَّد — عدّل crs-rules.js و docs/crs-backend-main.gs ثم أعد البناء */\n' + rules + '\n' + main);
console.log('docs/crs-backend.gs built');
