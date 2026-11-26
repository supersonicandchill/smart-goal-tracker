// Copies ONLY the app files into www/, which is what Capacitor packages into the iOS app.
// (Keeps node_modules, tests, scripts, and the .git folder out of the app bundle.)
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'www');
const files = ['index.html', 'css', 'js'];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of files) {
  fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
}
console.log('Built www/ with: ' + files.join(', '));
