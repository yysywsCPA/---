import { test, expect, type Page } from '@playwright/test';
import { addManualMessage } from './helpers';

const BASE = 'http://127.0.0.1:4180';

async function configureSync(page: Page, remotePath: string) {
  await page.goto('/#/backup');
  const panel = page.getByTestId('sync-panel');
  await expect(panel).toBeVisible();
  await page.getByTestId('sync-url').fill(`${BASE}/__jgy/`);
  await page.getByTestId('sync-path').fill(remotePath);
  await page.getByTestId('sync-username').fill('tester@example.com');
  await page.getByTestId('sync-password').fill('app-password');
  const enabled = page.getByRole('switch', { name: '启用云端同步' });
  if ((await enabled.getAttribute('aria-checked')) !== 'true') await enabled.click();
  const auto = page.getByRole('switch', { name: '自动同步' });
  if ((await auto.getAttribute('aria-checked')) === 'true') await auto.click();
  await page.getByTestId('sync-save').click();
  await expect(page.locator('.toast').filter({ hasText: '同步配置已保存' }).last()).toBeVisible();
}

async function clickSync(page: Page) {
  const response = page.waitForResponse((r) => r.url().includes('/api/sync/pull') && r.request().method() === 'POST');
  await page.getByTestId('sync-now').click();
  await response;
  await expect(page.getByTestId('sync-status')).toBeVisible({ timeout: 15_000 });
}

async function fetchRemote(page: Page, path: string) {
  return page.evaluate(async (p) => {
    const res = await fetch(`/__jgy/${p}`);
    if (!res.ok) return { status: res.status, body: null };
    return { status: res.status, body: await res.json() };
  }, path);
}

test('cloud sync WebDAV: Jianguoyun-style folders are created automatically (MKCOL trailing slash, 409 when parent missing)', async ({ browser }) => {
  test.setTimeout(60_000);
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const page = await ctx.newPage();
  try {
    await configureSync(page, 'daigan-sync/game-boosting-sync.json');
    // 首次拉取时父文件夹不存在（模拟坚果云 GET 409）→ 视为无云端文件，随后自动 MKCOL 创建文件夹并上传
    await clickSync(page);
    await expect(page.getByTestId('sync-status')).toContainText('已上传：本机数据较新');
    const remote = await fetchRemote(page, 'daigan-sync/game-boosting-sync.json');
    expect(remote.status).toBe(200);
    expect(remote.body.format).toBe('game-boosting-personal-backend-sync');

    // 只填以 / 结尾的文件夹路径时自动补全默认文件名并在该文件夹中创建同步文件
    await page.getByTestId('sync-path').fill('team-sync/');
    await page.getByTestId('sync-save').click();
    await expect(page.locator('.toast').filter({ hasText: '同步配置已保存' }).last()).toBeVisible();
    await expect(page.getByTestId('sync-path')).toHaveValue('team-sync/game-boosting-sync.json');
    await clickSync(page);
    await expect(page.getByTestId('sync-status')).toContainText('已上传：本机数据较新');
    const folderRemote = await fetchRemote(page, 'team-sync/game-boosting-sync.json');
    expect(folderRemote.status).toBe(200);
    expect(folderRemote.body.format).toBe('game-boosting-personal-backend-sync');

    // 修改本机数据后上传，再次同步：两端一致
    await page.goto('/#/home');
    await addManualMessage(page, { title: '同步测试消息', content: '触发本机数据更新' });
    await page.goto('/#/backup');
    await expect(page.getByTestId('sync-panel')).toBeVisible();
    await clickSync(page);
    await expect(page.getByTestId('sync-status')).toContainText('已上传：本机数据较新');
    await clickSync(page);
    await expect(page.getByTestId('sync-status')).toContainText('无需同步');
  } finally {
    await ctx.close();
  }
});
