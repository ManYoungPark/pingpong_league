import fs from 'node:fs';
import path from 'node:path';

const appDir = process.cwd();
const distDir = path.join(appDir, 'dist');
const distAssets = path.join(distDir, 'assets');
const v2Root = path.resolve(appDir, '..');
const targetAssets = path.join(v2Root, 'assets');
const targetIndex = path.join(v2Root, 'index.html');

if (!fs.existsSync(distDir) || !fs.existsSync(distAssets)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

// Clean stale hashed assets in v2/assets/
if (fs.existsSync(targetAssets)) {
  for (const name of fs.readdirSync(targetAssets)) {
    fs.unlinkSync(path.join(targetAssets, name));
  }
} else {
  fs.mkdirSync(targetAssets, { recursive: true });
}

// Copy dist/assets/* -> v2/assets/* and dist/index.html -> v2/index.html
for (const name of fs.readdirSync(distAssets)) {
  fs.copyFileSync(path.join(distAssets, name), path.join(targetAssets, name));
}
fs.copyFileSync(path.join(distDir, 'index.html'), targetIndex);

console.log('Published v2 static bundle to v2/index.html and v2/assets/');
