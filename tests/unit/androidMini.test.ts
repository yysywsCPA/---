import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const WWW = path.join(ROOT, 'android-mini', 'app', 'src', 'main', 'assets', 'www');
const ANDROID_MAIN = path.join(ROOT, 'android-mini', 'app', 'src', 'main');

const TAB_SCREENS: Array<[string, string]> = [
  ['home.html', 'home'],
  ['orders.html', 'orders'],
  ['price.html', 'price'],
  ['me.html', 'me'],
];
const SUB_SCREENS = ['order-detail.html', 'order-new.html'];
const ALL_SCREENS = ['home.html', 'orders.html', 'price.html', 'me.html', 'order-detail.html', 'order-new.html'];

function readScreen(name: string): string {
  return fs.readFileSync(path.join(WWW, name), 'utf8');
}

describe('Android mini app (小程序界面 WebView 包，安卓端已去掉消息功能)', () => {
  it('packages all 6 screens plus shared assets into assets/www (no messages page)', () => {
    for (const name of ALL_SCREENS) {
      expect(fs.existsSync(path.join(WWW, name)), name).toBe(true);
    }
    expect(fs.existsSync(path.join(WWW, 'messages.html'))).toBe(false);
    expect(fs.existsSync(path.join(WWW, 'index.html'))).toBe(true);
    for (const asset of ['tokens.css', 'app.css', 'icons.svg', 'android-extra.css', 'android-data.js', 'android-price.js', 'android-order.js', 'android.js']) {
      expect(fs.existsSync(path.join(WWW, asset)), asset).toBe(true);
    }
    // index.html is a copy of the home screen
    expect(fs.readFileSync(path.join(WWW, 'index.html'), 'utf8')).toBe(readScreen('home.html'));
  });

  it('expands the mini-program components: no <c-mp-*> left, fake status bar removed, android tweaks injected', () => {
    for (const name of ALL_SCREENS) {
      const html = readScreen(name);
      expect(html, name).not.toMatch(/<c-mp-/);
      expect(html, name).not.toContain('{{');
      expect(html, name).not.toContain('mp-status');
      expect(html, name).not.toContain('name="dsh-');
      expect(html, name).toContain('<link rel="stylesheet" href="android-extra.css">');
      expect(html, name).toContain('<script src="android.js"></script>');
      expect(html, name).toContain('<script src="android-data.js"></script>');
      expect(html, name).toContain('<script src="android-price.js"></script>');
      expect(html, name).toContain('<script src="android-order.js"></script>');
      expect(html.indexOf('src="android-data.js"'), name).toBeLessThan(html.indexOf('src="android.js"'));
      expect(html.indexOf('src="android-price.js"'), name).toBeLessThan(html.indexOf('src="android.js"'));
      expect(html, name).toContain('class="mp-nav"');
    }
  });

  it('tab screens render the 4-item tab bar (no messages) with the right active tab; sub screens keep back buttons without tab bar', () => {
    for (const [name, active] of TAB_SCREENS) {
      const html = readScreen(name);
      expect(html, name).toContain(`<nav class="mp-tabbar" data-active="${active}"`);
      for (const cls of ['mp-tab-home', 'mp-tab-orders', 'mp-tab-price', 'mp-tab-me']) {
        expect(html, `${name} ${cls}`).toContain(cls);
      }
      expect(html, name).not.toContain('mp-tab-messages');
      expect(html, name).toContain('href="home.html"');
      expect(html, name).toContain('href="orders.html"');
      expect(html, name).toContain('href="price.html"');
      expect(html, name).toContain('href="me.html"');
      expect(html, name).not.toContain('messages.html');
      expect(html, name).not.toContain('消息');
    }
    for (const name of SUB_SCREENS) {
      const html = readScreen(name);
      expect(html, name).not.toContain('class="mp-tabbar"');
      expect(html, name).toContain('data-back');
    }
  });

  it('keeps each screen’s interactive features (price sub-items, order picker, order filters)', () => {
    const price = readScreen('price.html');
    expect(price).toContain('class="sub-list"');
    expect(price).toContain('data-sum');
    expect(price).toContain('add-sub');

    const orderNew = readScreen('order-new.html');
    expect(orderNew).toContain('id="picker-sheet"');
    expect(orderNew).toContain('id="pk-total"');
    expect(orderNew).toContain('id="f-subtotal"');

    const orders = readScreen('orders.html');
    expect(orders).toContain('class="game-card');
    expect(orders).toContain('class="order-card');
    expect(orders).toContain('data-status="pending"');
  });

  it('removes the messages feature from the Android app (no messages page/tab, home cards, platform manager)', () => {
    expect(fs.existsSync(path.join(WWW, 'messages.html'))).toBe(false);
    const home = readScreen('home.html');
    expect(home).not.toContain('最新消息');
    expect(home).not.toContain('待处理消息');
    expect(home).not.toContain('消息聚合');
    expect(home).not.toContain('messages.html');
    expect(home).toContain('待完成订单');
    const me = readScreen('me.html');
    expect(me).not.toContain('平台管理');
    expect(me).not.toContain('小黑盒');
    expect(me).toContain('每日收入');
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('grid-template-columns: repeat(4, minmax(0, 1fr))');
  });

  it('makes price-list units editable and persists them (web source copied into assets/www)', () => {
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    const js = fs.readFileSync(path.join(WWW, 'android-price.js'), 'utf8');
    expect(css).toContain('.unit-input');
    expect(css).toContain('.sub-unit-input');
    expect(js).toContain('onUnitInput');
    expect(js).toContain('单位已更新');
    expect(js).toContain('sub-unit-input');
    expect(js).toContain('sumChildren');
    // 源文件位于 android-mini/web，构建时原样复制
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-price.js'), 'utf8')).toBe(js);
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-extra.css'), 'utf8')).toBe(css);
  });

  it('links home revenue to completed orders through the shared android-data layer', () => {
    const dataJs = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    for (const fn of ['seedOrders', 'completeOrder', 'computeRevenue', 'clearOrders', 'resetOrders']) {
      expect(dataJs, fn).toContain(fn);
    }
    expect(dataJs).toContain('completedAt');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-data.js'), 'utf8')).toBe(dataJs);

    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('renderHome');
    expect(js).toContain('computeRevenue');
    expect(js).toContain('订单数据已清空');

    const settings = fs.readFileSync(path.join(WWW, 'settings.html'), 'utf8');
    expect(settings).toContain('<script src="android-data.js"></script>');
    expect(settings).toContain('data.clearOrders(store)');
    expect(settings).toContain('data.resetOrders(store)');
  });

  it('computes order summary, game-group counts and tab badge from order data (not static text)', () => {
    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('renderOrders');
    expect(js).toContain('initOrders');
    expect(js).toContain('applyTabBadge');
    expect(js).toContain('orderStats');
    expect(js).toContain('gameCounts');
    const orders = readScreen('orders.html');
    // 订单页不再保留设计稿的静态内联脚本（旧计数逻辑），改由 android.js 数据渲染
    expect(orders).not.toMatch(/<script>[\s\S]*?<\/script>/);
  });

  it('renders the price list per game from price data so game categories stay switchable after clearing', () => {
    const dataJs = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    for (const fn of ['seedPriceData', 'getPriceData', 'writePriceData', 'priceDataCleared', 'priceStats']) {
      expect(dataJs, fn).toContain(fn);
    }
    const priceJs = fs.readFileSync(path.join(WWW, 'android-price.js'), 'utf8');
    expect(priceJs).toContain('DaiganPrice');
    expect(priceJs).toContain('data-price-game');
    expect(priceJs).toContain('该游戏还没有价目分组');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-price.js'), 'utf8')).toBe(priceJs);
    const priceHtml = readScreen('price.html');
    expect(priceHtml).toContain('<script src="android-price.js"></script>');
    expect(priceHtml).not.toMatch(/<script>[\s\S]*?<\/script>/);
  });

  it('creates new orders into the order data layer and renders their detail page', () => {
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    for (const fn of ['buildCatalog', 'saveNewOrder', 'renderDetail', 'initNewOrder', 'initDetail']) {
      expect(orderJs, fn).toContain(fn);
    }
    expect(orderJs).toContain('addOrder');
    expect(orderJs).toContain('completeOrder');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-order.js'), 'utf8')).toBe(orderJs);
    for (const file of ['order-detail.html', 'order-new.html']) {
      const html = readScreen(file);
      expect(html, file).toContain('<script src="android-order.js"></script>');
      expect(html, file).not.toMatch(/<script>[\s\S]*?<\/script>/);
    }
  });

  it('lets a single order be deleted with an in-app confirmation sheet', () => {
    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('data-delete');
    expect(js).toContain('android-confirm-sheet');
    expect(js).toContain('askDeleteOrder');
    expect(js).toContain('deleteOrder');
    expect(js).toContain('已删除订单「');
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.order-delete-btn');
    expect(css).toContain('.order-delete-confirm');
  });

  it('allows adding price groups and items from the price page (even after clearing data)', () => {
    const priceJs = fs.readFileSync(path.join(WWW, 'android-price.js'), 'utf8');
    for (const fn of ['openPriceForm', 'submitPriceForm', 'ensureFormSheet', 'data-role="add-item"']) {
      expect(priceJs, fn).toContain(fn);
    }
    expect(priceJs).toContain('已新增分组「');
    expect(priceJs).toContain('已新增项目「');
    expect(priceJs).toContain('请填写名称');
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.pf-input');
    expect(css).toContain('.add-item-btn');
  });

  it('supports hosting orders on Android (days, start/end dates, progress and daily reminders)', () => {
    const dataJs = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    for (const fn of ['hostingProgress', 'todayHostingReminders', 'isHostingOrder', 'addDaysToDateInput']) {
      expect(dataJs, fn).toContain(fn);
    }
    expect(dataJs).toContain('hostingDays');
    expect(dataJs).toContain('hostingStartAt');
    expect(dataJs).toContain('hostingEndAt');
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    for (const token of ['hosting-card', 'hosting-days', 'hosting-start', 'hosting-end', 'hosting-progress', '托管天数']) {
      expect(orderJs, token).toContain(token);
    }
    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('home-hosting-reminders');
    expect(js).toContain('今日托管提醒');
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.hosting-progress-track');
    expect(css).toContain('.hosting-form-grid');
  });

  it('supports customer account / password on Android orders (form fields + detail view with masking)', () => {
    const dataJs = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    expect(dataJs).toContain("account: 'wanfeng_01'");
    expect(dataJs).toContain("password: 'wf2026'");
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    for (const token of ['ensureCredentialFields', 'id="account"', 'id="password"', 'order-credentials', 'data-toggle-password', 'data-copy-cred']) {
      expect(orderJs, token).toContain(token);
    }
    expect(orderJs).toContain('客户账号信息');
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.cred-value');
    expect(css).toContain('.cred-password');
    expect(dataJs).toContain("order.account = '';");
    expect(dataJs).toContain("order.password = '';");
    expect(orderJs).toContain('账号密码已自动清除');
  });

  it('renders me-page revenue and data counts from the same data layer as the home page', () => {
    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('renderMe');
    expect(js).toContain("pageName() !== 'me.html'");
    expect(js).toContain('computeRevenue(orders)');
    expect(js).toContain('近 7 天 ');
    expect(js).toContain('每日收入');
    expect(js).toContain('.stats-row .stat');
    expect(js).toContain('价目项目');
  });

  it('provides real WebDAV cloud sync on Android with native HTTP bridge and folder auto-creation', () => {
    const syncJs = fs.readFileSync(path.join(WWW, 'android-sync.js'), 'utf8');
    for (const token of ['AndroidDav', "httpRequest('MKCOL'", 'ensureWebdavDirs', 'daigan-mini-sync', '已上传：本机数据较新', '云端文件夹无法创建或不存在']) {
      expect(syncJs, token).toContain(token);
    }
    const dataJs = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    expect(dataJs).toContain('dataUpdatedAt');
    const settings = fs.readFileSync(path.join(WWW, 'settings.html'), 'utf8');
    for (const id of ['sync-section', 'sync-url', 'sync-username', 'sync-password', 'sync-path', 'sync-save-config', 'sync-now-btn', 'sync-status-text']) {
      expect(settings, id).toContain(id);
    }
    expect(settings).toContain('android-sync.js');
    const java = fs.readFileSync(path.resolve(process.cwd(), 'android-mini', 'app', 'src', 'main', 'java', 'com', 'gamebackend', 'daigan', 'MainActivity.java'), 'utf8');
    expect(java).toContain('addJavascriptInterface(new AndroidDav(), "AndroidDav")');
    expect(java).toContain('public String request(String method, String urlStr, String headersJson, String body)');
    const build = fs.readFileSync(path.resolve(process.cwd(), 'scripts', 'build-android-mini.mjs'), 'utf8');
    expect(build).toContain('<script src="android-sync.js"></script>');
  });

  it('supports multiple sync methods on Android (WebDAV, GitHub Gist, custom HTTP, manual sync code)', () => {
    const syncJs = fs.readFileSync(path.join(WWW, 'android-sync.js'), 'utf8');
    for (const token of ['httpPull', 'httpPush', 'gistPull', 'gistPush', 'buildManualCode', 'importManualCode', 'api.github.com', 'Bearer ']) {
      expect(syncJs, token).toContain(token);
    }
    const settings = fs.readFileSync(path.join(WWW, 'settings.html'), 'utf8');
    for (const id of ['sync-provider', 'sync-http-url', 'sync-http-token', 'sync-gist-token', 'sync-gist-id', 'sync-manual-box', 'sync-code-input', 'sync-code-generate', 'sync-code-import']) {
      expect(settings, id).toContain(id);
    }
    for (const label of ['GitHub Gist', '自定义 HTTP 接口', '手动同步码']) {
      expect(settings, label).toContain(label);
    }
  });

  it('converts browser sync codes (game-boosting-personal-backend-sync) on both platforms', () => {
    const syncJs = fs.readFileSync(path.join(WWW, 'android-sync.js'), 'utf8');
    for (const token of ['PC_SYNC_FORMAT', 'game-boosting-personal-backend-sync', 'convertPcSyncToStoreData', '已导入浏览器同步码数据']) {
      expect(syncJs, token).toContain(token);
    }
    const pcConvert = fs.readFileSync(path.resolve(process.cwd(), 'src', 'domain', 'syncConvert.ts'), 'utf8');
    for (const token of ['ANDROID_SYNC_FORMAT', 'daigan-mini-sync', 'convertAndroidDataToAppData', 'androidGameKeyOf']) {
      expect(pcConvert, token).toContain(token);
    }
    const pcSync = fs.readFileSync(path.resolve(process.cwd(), 'src', 'domain', 'sync.ts'), 'utf8');
    expect(pcSync).toContain('convertAndroidDataToAppData');
    expect(pcSync).toContain('已导入安卓端同步码数据');
  });

  it('supports editing existing price lists and orders on Android', () => {
    const priceJs = fs.readFileSync(path.join(WWW, 'android-price.js'), 'utf8');
    for (const token of [
      'edit-group',
      'del-group',
      'edit-item',
      'del-item',
      'edit-parent',
      'del-parent',
      'performPriceDelete',
      'price-confirm-sheet',
      '编辑价目分组',
      '编辑价目项目',
      '编辑组合项',
      '已更新项目「',
      '已删除',
    ]) {
      expect(priceJs, token).toContain(token);
    }
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    for (const token of [
      'editingId',
      'customItems',
      'pick-item--custom',
      'edit-order-btn',
      '编辑订单',
      '保存修改',
      '订单已更新',
      'writeOrders',
      'data-role="remove-custom"',
    ]) {
      expect(orderJs, token).toContain(token);
    }
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.group-tools');
    expect(css).toContain('.price-del-btn');
    expect(css).toContain('.pf-check');
  });

  it('packages manual sync codes as shareable files on browser and Android', () => {
    const pcPanel = fs.readFileSync(path.resolve(process.cwd(), 'src', 'features', 'backup', 'SyncPanel.tsx'), 'utf8');
    for (const token of ['下载同步码文件', '导入同步码文件', 'sync-code-export', 'sync-code-import-file', 'sync-code-file-input', 'daigan-sync-code-', 'downloadText']) {
      expect(pcPanel, token).toContain(token);
    }
    const syncJs = fs.readFileSync(path.join(WWW, 'android-sync.js'), 'utf8');
    for (const token of ['exportManualCodeFile', 'importManualCodeFile', 'AndroidFiles', 'daigan-sync-code-', '已导出同步码文件']) {
      expect(syncJs, token).toContain(token);
    }
    const settings = fs.readFileSync(path.join(WWW, 'settings.html'), 'utf8');
    for (const id of ['sync-code-export', 'sync-code-import-file', 'sync-code-file-input']) {
      expect(settings, id).toContain(id);
    }
    const java = fs.readFileSync(path.resolve(process.cwd(), 'android-mini', 'app', 'src', 'main', 'java', 'com', 'gamebackend', 'daigan', 'MainActivity.java'), 'utf8');
    expect(java).toContain('addJavascriptInterface(new AndroidFiles(), "AndroidFiles")');
    expect(java).toContain('public String saveTextFile(String filename, String content, String mime)');
    expect(java).toContain('EXTRA_MIME_TYPES');
  });

  it('allows selecting all children in the Android order picker and editing sub-items / clearing units in price list', () => {
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    for (const token of ['pk-select-all', 'parentChildrenIds', '取消全选', '已全选 ']) {
      expect(orderJs, token).toContain(token);
    }
    const priceJs = fs.readFileSync(path.join(WWW, 'android-price.js'), 'utf8');
    for (const token of ['data-role="edit-child"', 'edit-child', '编辑子项目', '已更新子项目「', '单位已清除', 'typeof child.unit === \'string\'']) {
      expect(priceJs, token).toContain(token);
    }
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.pk-select-all');
    expect(css).toContain('.sub-item .icon-btn');
  });

  it('supports order task progress confirmation, hosting daily confirmation and proof images on Android', () => {
    const dataJs = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    for (const token of ['setItemCompleted', 'addItemProofImages', 'removeItemProofImage', 'confirmHostingDay', 'removeHostingDayConfirmation', 'addHostingDayProofImages', 'removeHostingDayProofImage', 'MAX_PROOF_IMAGES']) {
      expect(dataJs, token).toContain(token);
    }
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    for (const token of ['order-progress', 'hosting-daily', 'data-toggle-item', 'data-add-proof', 'data-remove-proof', 'data-hosting-confirm', 'compressProofFile', '已添加 ']) {
      expect(orderJs, token).toContain(token);
    }
    expect(orderJs).toContain('完成凭证');
    const syncJs = fs.readFileSync(path.join(WWW, 'android-sync.js'), 'utf8');
    expect(syncJs).toContain('completed: it.completed === true');
    expect(syncJs).toContain('hostingLogs: hostingLogs');
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.android-progress-item');
    expect(css).toContain('.proof-thumb');
  });

  it('ships an Android settings page that can delete / reset orders and price-list data', () => {
    const settingsPath = path.join(WWW, 'settings.html');
    expect(fs.existsSync(settingsPath)).toBe(true);
    const html = fs.readFileSync(settingsPath, 'utf8');
    expect(html).toContain('设置 · 代肝台');
    expect(html).toContain('data-action="delete-orders"');
    expect(html).toContain('data-action="reset-orders"');
    expect(html).toContain('data-action="delete-price"');
    expect(html).toContain('data-action="reset-price"');
    expect(html).toContain('data-action="reset-all"');
    expect(html).toContain('id="confirm-sheet"');
    expect(html).toContain('src="android.js"');
    expect(html).not.toMatch(/<c-mp-/);
    // 我的页设置入口在 android.js 中改为跳转 settings.html
    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('settings.html');
    expect(js).toContain('dataCleared');
    expect(js).toContain('applyDataState');
    // 源文件位于 android-mini/web，构建时原样复制
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'settings.html'), 'utf8')).toBe(html);
  });

  it('ships common settings: custom background color / image and an about section', () => {
    const html = fs.readFileSync(path.join(WWW, 'settings.html'), 'utf8');
    expect(html).toContain('外观设置');
    expect(html).toContain('背景颜色');
    expect(html).toContain('id="bg-color"');
    expect(html).toContain('id="bg-color-reset"');
    expect(html).toContain('data-preset="#0D0F13"');
    expect(html).toContain('id="bg-image-file"');
    expect(html).toContain('accept="image/*"');
    expect(html).toContain('id="bg-image-remove"');
    expect(html).toContain('id="bg-preview"');
    expect(html).toContain('关于');
    expect(html).toContain('1.0.0');

    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('applyAppearance');
    expect(js).toContain('store.bgColor');
    expect(js).toContain('store.bgImage');

    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.color-picker');
    expect(css).toContain('.swatch');
    expect(css).toContain('.bg-preview');

    // 安卓 WebView 支持 <input type="file"> 选择背景图片
    const activity = fs.readFileSync(path.join(ANDROID_MAIN, 'java', 'com', 'gamebackend', 'daigan', 'MainActivity.java'), 'utf8');
    expect(activity).toContain('onShowFileChooser');
    expect(activity).toContain('onActivityResult');
    expect(activity).toContain('image/*');
  });

  it('ships night / light / eye-care display modes applied via html[data-theme]', () => {
    const html = fs.readFileSync(path.join(WWW, 'settings.html'), 'utf8');
    expect(html).toContain('显示模式');
    expect(html).toContain('data-theme-option="dark"');
    expect(html).toContain('data-theme-option="light"');
    expect(html).toContain('data-theme-option="eye"');
    expect(html).toContain('夜间模式');
    expect(html).toContain('白天模式');
    expect(html).toContain('护眼模式');

    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('data-theme');
    expect(js).toContain("store.theme === 'light'");
    expect(js).toContain("store.theme === 'eye'");

    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('html[data-theme="light"]');
    expect(css).toContain('html[data-theme="eye"]');
    expect(css).toContain('.theme-seg');
    expect(css).toContain('.theme-opt');
  });

  it('lets users change their own username shown on the home greeting and me profile', () => {
    const html = fs.readFileSync(path.join(WWW, 'settings.html'), 'utf8');
    expect(html).toContain('个人设置');
    expect(html).toContain('id="username-input"');
    expect(html).toContain('maxlength="12"');
    expect(html).toContain('id="username-save"');
    expect(html).toContain('用户名已更新');
    expect(html).toContain('用户名不能为空');

    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('applyUsername');
    expect(js).toContain('store.username');
    expect(js).toContain('晚上好，');

    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.name-input');
    expect(css).toContain('.name-edit');
  });

  it('ships an Android shell that loads www/home.html and is configured for 代肝台 in portrait', () => {
    const manifest = fs.readFileSync(path.join(ANDROID_MAIN, 'AndroidManifest.xml'), 'utf8');
    expect(manifest).toContain('package="com.gamebackend.daigan"');
    expect(manifest).toContain('android:screenOrientation="portrait"');
    expect(manifest).toContain('android:minSdkVersion="29"');
    expect(manifest).toContain('android:targetSdkVersion="34"');
    const strings = fs.readFileSync(path.join(ANDROID_MAIN, 'res', 'values', 'strings.xml'), 'utf8');
    expect(strings).toContain('代肝台');
    const activity = fs.readFileSync(path.join(ANDROID_MAIN, 'java', 'com', 'gamebackend', 'daigan', 'MainActivity.java'), 'utf8');
    expect(activity).toContain('/www/home.html');
    expect(activity).toContain('shouldInterceptRequest');
    expect(activity).toContain('canGoBack');
    expect(fs.existsSync(path.join(ROOT, 'scripts', 'build-android-mini.mjs'))).toBe(true);
  });

  it('lets each order item be repriced inside the order only without changing the price list', () => {
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    expect(orderJs).toContain('effectiveUnitCents');
    expect(orderJs).toContain('priceOverrides');
    expect(orderJs).toContain('syncMainAmounts');
    expect(orderJs).toContain('priceEditHtml');
    expect(orderJs).toContain('item-price-input');
    expect(orderJs).toContain('custom-price');
    // 保存订单只写入订单数据，不写价目表
    const saveSection = orderJs.slice(orderJs.indexOf('function saveNewOrder'), orderJs.indexOf('function initNewOrder'));
    expect(saveSection).toContain('effectiveUnitCents(id, leaf)');
    expect(saveSection).not.toContain('writePriceData');
    // 源文件位于 android-mini/web，构建时原样复制
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-order.js'), 'utf8')).toBe(orderJs);

    const orderNew = readScreen('order-new.html');
    expect(orderNew).toContain('price-edit-hint');
    expect(orderNew).toContain('可单独修改每个项目的单价');
    expect(orderNew).toContain('不会改动价目表价格');

    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.item-price-input');
    expect(css).toContain('.item-price-row');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-extra.css'), 'utf8')).toBe(css);
  });

  it('bills monthly / yearly order items per day by total price divided by period days (order only)', () => {
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    expect(orderJs).toContain('dailyPeriodDays');
    expect(orderJs).toContain('dailyModes');
    expect(orderJs).toContain('toggle-daily');
    expect(orderJs).toContain('daily-days');
    expect(orderJs).toContain('dailyBilling');
    expect(orderJs).toContain('dailyPeriodDays');
    // 月 = 30 天，年 = 365 天；按天单价 = 总价 / 周期天数
    expect(orderJs).toContain("if (unit.indexOf('月') >= 0) return 30;");
    expect(orderJs).toContain("if (unit.indexOf('年') >= 0) return 365;");
    expect(orderJs).toContain('Math.round(toCents(dleaf.price) / periodDays)');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-order.js'), 'utf8')).toBe(orderJs);

    const orderNew = readScreen('order-new.html');
    expect(orderNew).toContain('按天计费');
    expect(orderNew).toContain('总价 ÷ 天数');

    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.daily-toggle');
    expect(css).toContain('.item-days-input');
  });

  it('supports enabling/disabling price items, bundles and sub-items on Android and excludes disabled ones from orders', () => {
    const priceJs = fs.readFileSync(path.join(WWW, 'android-price.js'), 'utf8');
    expect(priceJs).toContain('toggleEnabled');
    expect(priceJs).toContain('price-enable-check');
    expect(priceJs).toContain('sub-enable-check');
    expect(priceJs).toContain('toggle-enabled');
    expect(priceJs).toContain('isEnabled');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-price.js'), 'utf8')).toBe(priceJs);

    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    expect(orderJs).toContain('child.enabled !== false');
    expect(orderJs).toContain('parent.enabled === false');
    expect(orderJs).toContain('item.enabled === false');

    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.price-enable-check');
    expect(css).toContain('.sub-enable-check');
    expect(css).toContain('.price-disabled-badge');

    const homeJs = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(homeJs).toContain('mo-progress');
    expect(homeJs).toContain('订单完成进度');
    // 首页待完成订单展示客户账号（方便查看登号）
    expect(homeJs).toContain('mo-account');
    expect(homeJs).toContain('home-order-account');
    expect(homeJs).toContain('账号：');
    expect(css).toContain('.mo-account');
    // 首页待完成订单可下拉勾选代肝项目与每日托管完成情况
    expect(homeJs).toContain('data-home-expand');
    expect(homeJs).toContain('mo-expand-panel');
    expect(homeJs).toContain('data-home-item');
    expect(homeJs).toContain('data-home-day');
    expect(css).toContain('.mo-expand-panel');
    expect(css).toContain('.mo-check-item');
    const dataJsForHome = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    expect(dataJsForHome).toContain('hostingDayEntries');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-data.js'), 'utf8')).toBe(dataJsForHome);
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android.js'), 'utf8')).toBe(homeJs);
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-extra.css'), 'utf8')).toBe(css);
  });

  it('supports category tags and timed tags on Android price items with auto expiry, move-down and folding', () => {
    const dataJs = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    for (const fn of ['normalizePriceTags', 'getCategoryTag', 'getTimedTag', 'tagBadgesHtml', 'expirePriceDataObject', 'expireTimedPriceData', 'nextTimedExpiry']) {
      expect(dataJs, fn).toContain(fn);
    }
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-data.js'), 'utf8')).toBe(dataJs);
    const priceJs = fs.readFileSync(path.join(WWW, 'android-price.js'), 'utf8');
    for (const marker of ['pf-tag-category', 'pf-tag-timed', 'pf-tag-expires', 'toggle-expired', 'scheduleExpiry', '已到期项目']) {
      expect(priceJs, marker).toContain(marker);
    }
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-price.js'), 'utf8')).toBe(priceJs);
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    expect(orderJs).toContain('tagBadgesHtml');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-order.js'), 'utf8')).toBe(orderJs);
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.price-tag-badge');
    expect(css).toContain('.expired-toggle');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-extra.css'), 'utf8')).toBe(css);
    const js = fs.readFileSync(path.join(WWW, 'android.js'), 'utf8');
    expect(js).toContain('expireTimedPriceData');
  });

  it('adds keyword search to the Android order item picker (name / group / type tag / sub-item)', () => {
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    expect(orderJs).toContain('pickerMatchesKeyword');
    expect(orderJs).toContain('pickerKeyword');
    expect(orderJs).toContain('没有匹配');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-order.js'), 'utf8')).toBe(orderJs);
    const html = readScreen('order-new.html');
    expect(html).toContain('id="pk-search"');
    expect(html).toContain('搜索价目项目');
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.pk-search-input');
  });

  it('syncs linked projects to Android: multi-link, quantity, child selection, nested pricing and order picker totals', () => {
    const dataJs = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    for (const fn of ['buildLinkIndex', 'getEffectivePriceCents', 'getLinkedTargetCents', 'getTargetUnits', 'getLinkedQty', 'linkedSummaryText']) {
      expect(dataJs, fn).toContain(fn);
    }
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-data.js'), 'utf8')).toBe(dataJs);
    const priceJs = fs.readFileSync(path.join(WWW, 'android-price.js'), 'utf8');
    for (const marker of ['renderLinkSection', 'applyLinkFieldsToNode', 'pf-link-section', 'link-toggle', 'link-child', 'link-qty', 'pf-allow-linked-qty', 'pf-allow-linked-child']) {
      expect(priceJs, marker).toContain(marker);
    }
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-price.js'), 'utf8')).toBe(priceJs);
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    expect(orderJs).toContain('buildLinkIndex');
    expect(orderJs).toContain('关联合计');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-order.js'), 'utf8')).toBe(orderJs);
    const css = fs.readFileSync(path.join(WWW, 'android-extra.css'), 'utf8');
    expect(css).toContain('.pf-link-section');
    expect(css).toContain('.pf-link-picker');
    // 关联项目在当前项目内的独立价格 / 单位设置
    expect(dataJs).toContain('linkedItemOverrides');
    expect(dataJs).toContain('getLinkedOverride');
    expect(dataJs).toContain('linkedOverrideUnit');
    expect(priceJs).toContain('link-override-price');
    expect(priceJs).toContain('link-override-unit');
    expect(priceJs).toContain('link-unit-follow');
    // 编辑弹窗打开时立即聚焦名称输入框，避免延迟抢占焦点把输入内容写到名称框
    expect(priceJs).toContain('nameInput.focus({ preventScroll: true })');
    expect(priceJs).not.toContain('setTimeout(function () { nameInput.focus(); }, 30)');
    expect(priceJs).toContain('linkedDisplayUnit');
    expect(priceJs).toContain('linkedItemOverrides');
    expect(orderJs).toContain('linkedOverrideUnit');
    expect(orderJs).toContain('hideUnit');
    expect(css).toContain('.pf-link-override');
  });

  it('maps PC tags, enabled state, linked settings and arbitrary bundles when converting PC sync codes to Android', () => {
    const syncJs = fs.readFileSync(path.join(WWW, 'android-sync.js'), 'utf8');
    for (const marker of ['mapPcTags', 'mapPcLinked', "kind = /地图/", "'bundle'", 'allowLinkedQuantity', 'allowLinkedChildSelection']) {
      expect(syncJs, marker).toContain(marker);
    }
    expect(syncJs).toContain('linkedItemQuantities');
    expect(syncJs).toContain('linkedItemChildIds');
    expect(syncJs).toContain('linkedItemOverrides');
    expect(syncJs).toContain('enabled: c.enabled !== false');
    expect(syncJs).toContain('enabled: p.enabled !== false');
    expect(syncJs).toContain('enabled: it.enabled !== false');
  });

  it('optimizes Android runtime: cached store parsing, debounced price saves, in-place collapse and stepper updates', () => {
    const dataJs = fs.readFileSync(path.join(WWW, 'android-data.js'), 'utf8');
    for (const marker of ['_storeCache', 'savePriceDataSoon', 'flushStore', 'pagehide', 'beforeunload']) {
      expect(dataJs, marker).toContain(marker);
    }
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-data.js'), 'utf8')).toBe(dataJs);
    const priceJs = fs.readFileSync(path.join(WWW, 'android-price.js'), 'utf8');
    for (const marker of ['refreshComputedPrices', 'classList.toggle(\'is-collapsed\'', 'subListEl.hidden', 'savePriceDataSoon']) {
      expect(priceJs, marker).toContain(marker);
    }
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-price.js'), 'utf8')).toBe(priceJs);
    const orderJs = fs.readFileSync(path.join(WWW, 'android-order.js'), 'utf8');
    expect(orderJs).toContain('只更新当前行与合计');
    expect(orderJs).toContain('syncMainAmounts();');
    expect(fs.readFileSync(path.join(ROOT, 'android-mini', 'web', 'android-order.js'), 'utf8')).toBe(orderJs);
  });
});
