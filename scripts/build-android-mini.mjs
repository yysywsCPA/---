import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * 把 design/daigan-mini 的 7 屏小程序界面打成安卓 WebView APK：
 *  - 去掉预览用假状态栏 <c-mp-status>
 *  - 把 <c-mp-tabbar active="…"> 展开成真实底栏（来自 components/mp-tabbar.html）
 *  - 追加 android-extra.css / android.js 适配安卓安全区与返回键
 * 设计目录只读，不改动 design/ 下任何文件。
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DESIGN = path.join(ROOT, 'design', 'daigan-mini');
const ANDROID = path.join(ROOT, 'android-mini');
const APP_MAIN = path.join(ANDROID, 'app', 'src', 'main');
const BUILD = path.join(os.tmpdir(), 'daigan-mini-android-build');
const RELEASE = path.join(ROOT, 'release');
const APK_NAME = 'daigan-mini-android-debug.apk';
const SCREENS = ['home.html', 'messages.html', 'orders.html', 'price.html', 'me.html', 'order-detail.html', 'order-new.html'];

function fail(message) {
  console.error(`\n[安卓构建失败] ${message}`);
  process.exit(1);
}

function run(cmd, args, options = {}) {
  console.log(`> ${path.basename(cmd)} ${args.join(' ').slice(0, 240)}`);
  const res = spawnSync(cmd, args, {
    cwd: options.cwd || ROOT,
    stdio: 'inherit',
    shell: options.shell ?? false,
    env: process.env,
  });
  if (res.error) fail(`无法执行 ${cmd}：${res.error.message}`);
  if (res.status !== 0) fail(`${path.basename(cmd)} 退出码 ${res.status}`);
}

function findSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    'D:\\Android\\android-sdk',
    path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk'),
    'C:\\Android\\Sdk',
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'platforms')) && fs.existsSync(path.join(dir, 'build-tools'))) {
      return dir;
    }
  }
  fail('未找到 Android SDK。请设置 ANDROID_HOME，或把 Android SDK 放到 D:\\Android\\android-sdk。');
}

function versionNumber(name) {
  const m = name.match(/(\d+)(?:\.(\d+))?/);
  return m ? Number(m[1]) * 1000 + Number(m[2] || 0) : 0;
}

function findBuildTools(sdk) {
  const dir = path.join(sdk, 'build-tools');
  const versions = fs
    .readdirSync(dir)
    .filter((v) => fs.existsSync(path.join(dir, v, 'aapt2.exe')) && fs.existsSync(path.join(dir, v, 'lib', 'd8.jar')))
    .sort((a, b) => versionNumber(b) - versionNumber(a));
  if (!versions.length) fail(`未在 ${dir} 找到可用的 build-tools（需要 aapt2.exe 与 lib/d8.jar）。`);
  return path.join(dir, versions[0]);
}

function findPlatform(sdk) {
  const dir = path.join(sdk, 'platforms');
  const versions = fs
    .readdirSync(dir)
    .map((name) => {
      const m = name.match(/^android-(\d+)$/);
      return m ? { name, api: Number(m[1]) } : null;
    })
    .filter(Boolean)
    .filter((x) => x.api >= 29 && fs.existsSync(path.join(dir, x.name, 'android.jar')))
    .sort((a, b) => b.api - a.api);
  if (!versions.length) fail(`未在 ${dir} 找到 API ≥ 29 的平台（android.jar）。`);
  return { dir: path.join(dir, versions[0].name), api: versions[0].api, jar: path.join(dir, versions[0].name, 'android.jar') };
}

function findJdk() {
  const candidates = [process.env.JAVA_HOME];
  try {
    const res = spawnSync('java', ['-XshowSettings:properties', '-version'], { encoding: 'utf8' });
    const out = `${res.stdout || ''}\n${res.stderr || ''}`;
    const m = out.match(/java\.home\s*=\s*(.+)/);
    if (m) candidates.push(m[1].trim());
  } catch {
    // ignore
  }
  for (const home of candidates.filter(Boolean)) {
    const bin = path.join(home, 'bin');
    if (['javac.exe', 'jar.exe', 'keytool.exe'].every((f) => fs.existsSync(path.join(bin, f)))) {
      return { home, javac: path.join(bin, 'javac.exe'), jar: path.join(bin, 'jar.exe'), keytool: path.join(bin, 'keytool.exe') };
    }
  }
  fail('未找到可用 JDK（需要 javac / jar / keytool；请安装 JDK 11+ 并设置 JAVA_HOME）。');
}

function collectFiles(dir, ext) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(p, ext));
    else if (entry.name.endsWith(ext)) out.push(p);
  }
  return out;
}

const EXTRA_CSS = `/* 安卓 WebView 适配：系统自带状态栏；底部安全区改由 env() 计算 */
.mp-tabbar {
  height: calc(50px + env(safe-area-inset-bottom));
  padding-bottom: env(safe-area-inset-bottom);
}
.mp-actionbar {
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
}
.sheet {
  padding-bottom: calc(18px + env(safe-area-inset-bottom));
}
html, body {
  overscroll-behavior-y: none;
}
body {
  -webkit-touch-callout: none;
}
`;

const EXTRA_JS = `(function () {
  // 返回按钮：有历史记录时返回上一页，否则走链接目标
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-back]') : null;
    if (!el) return;
    if (window.history.length > 1) {
      e.preventDefault();
      window.history.back();
    }
  }, true);

  // 代肝订单页：游戏分类卡片筛选（与小程序的分类筛选一致），并与状态筛选联动
  var orderCards = Array.prototype.slice.call(document.querySelectorAll('.order-list .order-card'));
  var gameCards = Array.prototype.slice.call(document.querySelectorAll('.hscroll .game-card'));
  var emptyEl = document.querySelector('.order-empty');
  if (orderCards.length && gameCards.length) {
    var applyFilters = function () {
      var activeGame = document.querySelector('.hscroll .game-card.is-active');
      var gameName = activeGame && activeGame.querySelector('.gc-name')
        ? activeGame.querySelector('.gc-name').textContent.trim()
        : '全部订单';
      var activeStatus = document.querySelector('.seg button.is-active');
      var status = activeStatus ? activeStatus.dataset.status : 'all';
      var shown = 0;
      orderCards.forEach(function (order) {
        var badge = order.querySelector('.game-badge');
        var gn = badge ? badge.textContent.trim() : '';
        var gameOk = gameName === '全部订单' || (gameName === '未分类' ? !gn : gn === gameName);
        var statusOk = status === 'all' || order.dataset.status === status;
        var ok = gameOk && statusOk;
        order.hidden = !ok;
        if (ok) shown++;
      });
      if (emptyEl) emptyEl.classList.toggle('is-show', shown === 0);
    };
    gameCards.forEach(function (card) {
      card.addEventListener('click', function (e) {
        e.preventDefault();
        gameCards.forEach(function (c) { c.classList.toggle('is-active', c === card); });
        applyFilters();
      });
    });
    // 设计稿脚本先按状态筛选，这里在其后再叠加当前游戏分类
    Array.prototype.slice.call(document.querySelectorAll('.seg button')).forEach(function (btn) {
      btn.addEventListener('click', function () { applyFilters(); });
    });
  }
})();
`;

function buildWww(destDir) {
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.mkdirSync(destDir, { recursive: true });

  const tabbarSrc = fs.readFileSync(path.join(DESIGN, 'components', 'mp-tabbar.html'), 'utf8');
  const tabbarFor = (active) => tabbarSrc.replace(/\{\{\s*active\s*\|\s*home\s*\}\}/, active).trim();

  let homeHtml = '';
  for (const file of SCREENS) {
    const src = fs.readFileSync(path.join(DESIGN, file), 'utf8');
    let html = src;
    // 1) 去掉假状态栏（安卓系统状态栏已在页面外）
    html = html.replace(/^\s*<c-mp-status><\/c-mp-status>\s*$/m, '');
    // 2) 展开底栏组件
    html = html.replace(/<c-mp-tabbar active="([a-z]+)"><\/c-mp-tabbar>/g, (_, active) => tabbarFor(active));
    // 3) 追加安卓适配样式与脚本
    html = html.replace(
      /(<link rel="stylesheet" href="app\.css">)/,
      '$1\n  <link rel="stylesheet" href="android-extra.css">',
    );
    html = html.replace(/<\/body>/, '  <script src="android.js"></script>\n</body>');
    if (/<c-mp-/.test(html)) fail(`${file} 仍有未展开的自定义元素`);
    html = html.replace(/\s*<meta name="dsh-[^>]*>/g, '');
    fs.writeFileSync(path.join(destDir, file), html, 'utf8');
    if (file === 'home.html') homeHtml = html;
  }
  fs.writeFileSync(path.join(destDir, 'index.html'), homeHtml, 'utf8');
  fs.copyFileSync(path.join(DESIGN, 'tokens.css'), path.join(destDir, 'tokens.css'));
  fs.copyFileSync(path.join(DESIGN, 'app.css'), path.join(destDir, 'app.css'));
  fs.copyFileSync(path.join(DESIGN, 'icons.svg'), path.join(destDir, 'icons.svg'));
  fs.writeFileSync(path.join(destDir, 'android-extra.css'), EXTRA_CSS, 'utf8');
  fs.writeFileSync(path.join(destDir, 'android.js'), EXTRA_JS, 'utf8');
}

const sdk = findSdk();
const buildTools = findBuildTools(sdk);
const platform = findPlatform(sdk);
const jdk = findJdk();
console.log(`使用 SDK：${sdk}`);
console.log(`build-tools：${buildTools}`);
console.log(`platform：${platform.dir}`);
console.log(`JDK：${jdk.home}`);

// 1. 生成前端资源并复制到 Android assets 与临时构建目录
const www = path.join(APP_MAIN, 'assets', 'www');
fs.rmSync(BUILD, { recursive: true, force: true });
buildWww(www);
fs.mkdirSync(path.join(BUILD, 'assets'), { recursive: true });
fs.cpSync(www, path.join(BUILD, 'assets', 'www'), { recursive: true });
console.log(`小程序 7 屏资源已生成到 ${www}`);

// 2. 编译并链接 Android 资源（源码复制到 ASCII 临时构建目录）
const stagedMain = path.join(BUILD, 'src', 'main');
fs.mkdirSync(path.join(stagedMain, 'java'), { recursive: true });
fs.cpSync(path.join(APP_MAIN, 'res'), path.join(stagedMain, 'res'), { recursive: true });
fs.copyFileSync(path.join(APP_MAIN, 'AndroidManifest.xml'), path.join(stagedMain, 'AndroidManifest.xml'));
fs.cpSync(path.join(APP_MAIN, 'java'), path.join(stagedMain, 'java'), { recursive: true });
fs.mkdirSync(path.join(BUILD, 'compiled'), { recursive: true });
fs.mkdirSync(path.join(BUILD, 'gen'), { recursive: true });
fs.mkdirSync(path.join(BUILD, 'classes'), { recursive: true });
fs.mkdirSync(path.join(BUILD, 'dex'), { recursive: true });
fs.mkdirSync(RELEASE, { recursive: true });

const resDir = path.join(stagedMain, 'res');
const manifest = path.join(stagedMain, 'AndroidManifest.xml');
const assetsRoot = path.join(BUILD, 'assets');
const compiledRes = path.join(BUILD, 'compiled', 'res.zip');
const unsignedApk = path.join(BUILD, 'unsigned.apk');

run(path.join(buildTools, 'aapt2.exe'), ['compile', '--dir', resDir, '-o', compiledRes]);
run(path.join(buildTools, 'aapt2.exe'), [
  'link',
  '-o',
  unsignedApk,
  '-I',
  platform.jar,
  '--manifest',
  manifest,
  '-R',
  compiledRes,
  '--java',
  path.join(BUILD, 'gen'),
  '--min-sdk-version',
  '29',
  '--target-sdk-version',
  '34',
  '--version-code',
  '1',
  '--version-name',
  '1.0.0',
  '--auto-add-overlay',
]);

// 3. 编译 Java 源码
const javaSources = [...collectFiles(path.join(BUILD, 'gen'), '.java'), path.join(stagedMain, 'java', 'com', 'gamebackend', 'daigan', 'MainActivity.java')];
run(jdk.javac, [
  '-encoding',
  'UTF-8',
  '-source',
  '8',
  '-target',
  '8',
  '-Xlint:-options',
  '-classpath',
  platform.jar,
  '-d',
  path.join(BUILD, 'classes'),
  ...javaSources,
]);

// 4. 转换为 dex
const classFiles = collectFiles(path.join(BUILD, 'classes'), '.class');
run('java', [
  '-cp',
  path.join(buildTools, 'lib', 'd8.jar'),
  'com.android.tools.r8.D8',
  '--release',
  '--lib',
  platform.jar,
  '--min-api',
  '29',
  '--output',
  path.join(BUILD, 'dex'),
  ...classFiles,
]);
if (!fs.existsSync(path.join(BUILD, 'dex', 'classes.dex'))) fail('d8 未生成 classes.dex');

// 5. 将前端资源与 classes.dex 加入 APK（使用 .NET ZipArchive 确保 zip 内路径使用正斜杠）
const assetFiles = collectFiles(assetsRoot, '').map((p) => ({
  src: p,
  name: `assets/${path.relative(assetsRoot, p).split(path.sep).join('/')}`,
}));
if (assetFiles.length === 0) fail('未找到要打包的前端资源文件');
addZipEntries(unsignedApk, [...assetFiles, { src: path.join(BUILD, 'dex', 'classes.dex'), name: 'classes.dex' }]);

// 6. 对齐
const alignedApk = path.join(BUILD, 'aligned.apk');
run(path.join(buildTools, 'zipalign.exe'), ['-f', '4', unsignedApk, alignedApk]);

// 7. 生成（或复用）调试签名并签名
const projectKeystore = path.join(ANDROID, 'keystore', 'debug.keystore');
const keystore = path.join(BUILD, 'debug.keystore');
if (fs.existsSync(projectKeystore)) fs.copyFileSync(projectKeystore, keystore);
if (!fs.existsSync(keystore)) {
  run(jdk.keytool, [
    '-genkeypair',
    '-keystore',
    keystore,
    '-storepass',
    'android',
    '-alias',
    'androiddebugkey',
    '-keypass',
    'android',
    '-dname',
    'CN=Android Debug,O=Android,C=US',
    '-keyalg',
    'RSA',
    '-keysize',
    '2048',
    '-validity',
    '10000',
  ]);
  fs.mkdirSync(path.dirname(projectKeystore), { recursive: true });
  fs.copyFileSync(keystore, projectKeystore);
}
const outputApk = path.join(BUILD, 'signed.apk');
run('java', [
  '-jar',
  path.join(buildTools, 'lib', 'apksigner.jar'),
  'sign',
  '--ks',
  keystore,
  '--ks-pass',
  'pass:android',
  '--key-pass',
  'pass:android',
  '--ks-key-alias',
  'androiddebugkey',
  '--out',
  outputApk,
  alignedApk,
]);
run('java', ['-jar', path.join(buildTools, 'lib', 'apksigner.jar'), 'verify', '--verbose', outputApk]);
run(path.join(buildTools, 'aapt2.exe'), ['dump', 'badging', outputApk]);
const finalApk = path.join(RELEASE, APK_NAME);
fs.mkdirSync(RELEASE, { recursive: true });
fs.copyFileSync(outputApk, finalApk);
const size = (fs.statSync(finalApk).size / 1024 / 1024).toFixed(2);
console.log(`\n[安卓构建成功] APK：${finalApk}（${size} MB）`);

function addZipEntries(apkPath, entries) {
  const scriptPath = path.join(BUILD, 'add-zip-entries.ps1');
  const lines = [
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName System.IO.Compression',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    `$zip = [System.IO.Compression.ZipFile]::Open('${apkPath.replace(/'/g, "''")}', [System.IO.Compression.ZipArchiveMode]::Update)`,
  ];
  for (const e of entries) {
    const src = e.src.replace(/'/g, "''");
    const name = e.name.replace(/'/g, "''");
    lines.push(`$old = $zip.GetEntry('${name}'); if ($old) { $old.Delete() }`);
    lines.push(
      `[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, '${src}', '${name}', [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null`,
    );
  }
  lines.push('$zip.Dispose()');
  fs.writeFileSync(scriptPath, lines.join('\r\n'), 'utf8');
  run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath]);
}
