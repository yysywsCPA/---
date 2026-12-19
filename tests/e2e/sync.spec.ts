import { test, expect, type Page } from '@playwright/test';
import { addManualMessage } from './helpers';

const BASE = 'http://127.0.0.1:4180';

async function configureSync(page: Page, remotePath: string) {
  await page.goto('/#/backup');
  const panel = page.getByTestId('sync-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('坚果云 WebDAV');
  await page.getByTestId('sync-url').fill(`${BASE}/__dav/`);
  await page.getByTestId('sync-path').fill(remotePath);
  await page.getByTestId('sync-username').fill('tester@example.com');
  await page.getByTestId('sync-password').fill('app-password');
  const enabled = page.getByRole('switch', { name: '启用云端同步' });
  if ((await enabled.getAttribute('aria-checked')) !== 'true') await enabled.click();
  const auto = page.getByRole('switch', { name: '自动同步' });
  if ((await auto.getAttribute('aria-checked')) === 'true') await auto.click();
  await page.getByTestId('sync-save').click();
  await expect(page.locator('.toast').filter({ hasText: '同步配置已保存' })).toBeVisible();
}

async function syncAndWait(page: Page, action: 'upload' | 'download', expectedText: string) {
  const endpoint = action === 'upload' ? '/api/sync/push' : '/api/sync/pull';
  const responsePromise = page.waitForResponse((r) => r.url().includes(endpoint) && r.request().method() === 'POST');
  await page.getByTestId('sync-now').click();
  await responsePromise;
  await expect(page.getByTestId('sync-status')).toContainText(expectedText, { timeout: 15_000 });
  await expect(page.locator('.toast').filter({ hasText: expectedText }).last()).toBeVisible();
}

async function remoteFile(page: Page, remotePath: string) {
  return page.evaluate(async (path) => {
    const res = await fetch(`/__dav/${path}`);
    if (!res.ok) return null;
    return res.json();
  }, remotePath);
}

async function localEnvelope(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('gongzuo-shenghuo-app:v1') || '{}'));
}

async function goHome(page: Page) {
  await page.locator('.nav-item', { hasText: '首页' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('首页');
}

test('cloud sync via WebDAV: two devices exchange data, latest timestamp wins and fresh devices pull cloud data first', async ({ browser }) => {
  test.setTimeout(90_000);
  const remotePath = `sync-${Date.now()}.json`;
  const ctxA = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const ctxB = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  try {
    // Device A: no remote file -> uploads local seed first
    await configureSync(pageA, remotePath);
    await syncAndWait(pageA, 'upload', '已上传：本机数据较新');
    let remote = await remoteFile(pageA, remotePath);
    expect(remote.format).toBe('game-boosting-personal-backend-sync');
    expect(remote.schemaVersion).toBe(1);
    expect(remote.deviceName).toBe('电脑端');
    expect(remote.savedAt).toBe((await localEnvelope(pageA)).savedAt);
    expect(remote.data.messages).toHaveLength(0);

    // Device A creates data -> newer local data is uploaded
    await addManualMessage(pageA, { title: 'PC端同步消息', content: '来自电脑端的消息内容' });
    await syncAndWait(pageA, 'upload', '已上传：本机数据较新');
    remote = await remoteFile(pageA, remotePath);
    expect(remote.data.messages.map((m: { title: string }) => m.title)).toEqual(['PC端同步消息']);
    expect(remote.savedAt).toBe((await localEnvelope(pageA)).savedAt);

    // Device B (fresh pristine install): pulls remote even though its local seed was just created
    await configureSync(pageB, remotePath);
    await syncAndWait(pageB, 'download', '已下载：云端数据较新');
    await expect(pageB.getByTestId('sync-status')).toContainText('来自电脑端');
    await goHome(pageB);
    await expect(pageB.getByTestId('home-messages')).toContainText('PC端同步消息');
    expect((await localEnvelope(pageB)).data.meta.pristine).toBe(false);
    expect((await localEnvelope(pageB)).data.messages[0].title).toBe('PC端同步消息');

    // Device B adds a message and syncs -> uploaded to cloud
    await addManualMessage(pageB, { title: '手机端同步消息', content: '来自手机端的消息内容' });
    await pageB.locator('.nav-item', { hasText: '数据备份' }).click();
    await expect(pageB.getByTestId('sync-panel')).toBeVisible();
    await syncAndWait(pageB, 'upload', '已上传：本机数据较新');
    remote = await remoteFile(pageB, remotePath);
    expect(remote.data.messages.map((m: { title: string }) => m.title).sort()).toEqual(['PC端同步消息', '手机端同步消息'].sort());
    expect(remote.deviceName).toBe('电脑端'); // browser context used for E2E runs in desktop web mode

    // Device A syncs -> remote is newer -> downloads phone message
    await syncAndWait(pageA, 'download', '已下载：云端数据较新');
    await goHome(pageA);
    await expect(pageA.getByTestId('home-messages')).toContainText('PC端同步消息');
    await expect(pageA.getByTestId('home-messages')).toContainText('手机端同步消息');

    // Latest-wins conflict: A has an older unsynced change, B pushes a newer change; A sync discards its older local change
    await addManualMessage(pageA, { title: 'A的较旧改动', content: '稍后会被较新的云端数据覆盖' });
    await pageA.waitForTimeout(120);
    await addManualMessage(pageB, { title: 'B的较新改动', content: '这是更新的云端数据' });
    await syncAndWait(pageB, 'upload', '已上传：本机数据较新');
    remote = await remoteFile(pageB, remotePath);
    expect(remote.data.messages.map((m: { title: string }) => m.title)).toContain('B的较新改动');

    await pageA.locator('.nav-item', { hasText: '数据备份' }).click();
    await expect(pageA.getByTestId('sync-panel')).toBeVisible();
    await syncAndWait(pageA, 'download', '已下载：云端数据较新');
    await goHome(pageA);
    await expect(pageA.getByTestId('home-messages')).toContainText('B的较新改动');
    await expect(pageA.getByTestId('home-messages')).toContainText('手机端同步消息');
    await expect(pageA.getByTestId('home-messages')).not.toContainText('A的较旧改动');
    expect((await localEnvelope(pageA)).data.messages.map((m: { title: string }) => m.title)).not.toContain('A的较旧改动');
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});
