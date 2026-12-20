import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { setAppTitle } from './helpers';

const BASE = 'http://127.0.0.1:4180';

async function newDesktopPage(browser: import('@playwright/test').Browser) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const page = await ctx.newPage();
  return { ctx, page };
}

async function enableSync(page: Page) {
  const enabled = page.getByRole('switch', { name: '启用云端同步' });
  if ((await enabled.getAttribute('aria-checked')) !== 'true') await enabled.click();
  const auto = page.getByRole('switch', { name: '自动同步' });
  if ((await auto.getAttribute('aria-checked')) === 'true') await auto.click();
}

test('cloud sync alternatives: manual sync code transfers data between two devices offline', async ({ browser }) => {
  const a = await newDesktopPage(browser);
  const b = await newDesktopPage(browser);
  try {
    await a.page.goto('/#/home');
    await setAppTitle(a.page, '离线同步标题');
    await a.page.goto('/#/backup');
    await expect(a.page.getByTestId('sync-panel')).toBeVisible();
    await a.page.getByTestId('sync-provider').selectOption('manual');
    await expect(a.page.getByTestId('sync-manual-box')).toBeVisible();
    await expect(a.page.getByTestId('sync-now')).toHaveCount(0);
    await a.page.getByTestId('sync-code-generate').click();
    const code = await a.page.getByTestId('sync-code').inputValue();
    expect(code).toContain('game-boosting-personal-backend-sync');
    expect(code).toContain('离线同步标题');

    // 设备 B：错误的同步码会被拒绝
    await b.page.goto('/#/backup');
    await b.page.getByTestId('sync-provider').selectOption('manual');
    await b.page.getByTestId('sync-code').fill('invalid-code');
    await b.page.getByTestId('sync-code-import').click();
    await expect(b.page.locator('.toast').filter({ hasText: '同步码格式不正确' }).last()).toBeVisible();

    // 粘贴设备 A 的同步码并导入
    await b.page.getByTestId('sync-code').fill(code);
    await b.page.getByTestId('sync-code-import').click();
    await expect(b.page.locator('.toast').filter({ hasText: '已导入同步码数据' }).last()).toBeVisible();
    await expect(b.page.locator('.brand-name-text')).toHaveText('离线同步标题');
  } finally {
    await a.ctx.close();
    await b.ctx.close();
  }
});

test('cloud sync alternatives: custom HTTP endpoint provider uploads and downloads across devices', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await newDesktopPage(browser);
  const b = await newDesktopPage(browser);
  try {
    await a.page.goto('/#/home');
    await setAppTitle(a.page, 'HTTP同步标题');
    await a.page.goto('/#/backup');
    await expect(a.page.getByTestId('sync-panel')).toBeVisible();
    await a.page.getByTestId('sync-provider').selectOption('http');
    await a.page.getByTestId('sync-url').fill(`${BASE}/__http/sync`);
    await a.page.getByTestId('sync-token').fill('http-token');
    await enableSync(a.page);
    await a.page.getByTestId('sync-save').click();
    await expect(a.page.locator('.toast').filter({ hasText: '同步配置已保存' }).last()).toBeVisible();

    const pullResp = a.page.waitForResponse((r) => r.url().includes('/api/sync/pull'));
    await a.page.getByTestId('sync-now').click();
    await pullResp;
    await expect(a.page.getByTestId('sync-status')).toContainText('已上传：本机数据较新');
    const remote = await a.page.evaluate(async () => {
      const res = await fetch('/__http/sync', { headers: { Authorization: 'Bearer http-token' } });
      return res.ok ? res.json() : null;
    });
    expect(remote.format).toBe('game-boosting-personal-backend-sync');
    expect(remote.data.settings.appTitle).toBe('HTTP同步标题');

    // 设备 B 使用同一 HTTP 接口与 Token，首次同步拉取云端数据
    await b.page.goto('/#/backup');
    await b.page.getByTestId('sync-provider').selectOption('http');
    await b.page.getByTestId('sync-url').fill(`${BASE}/__http/sync`);
    await b.page.getByTestId('sync-token').fill('http-token');
    await enableSync(b.page);
    await b.page.getByTestId('sync-save').click();
    await expect(b.page.locator('.toast').filter({ hasText: '同步配置已保存' }).last()).toBeVisible();
    const pullB = b.page.waitForResponse((r) => r.url().includes('/api/sync/pull'));
    await b.page.getByTestId('sync-now').click();
    await pullB;
    await expect(b.page.getByTestId('sync-status')).toContainText('已下载：云端数据较新');
    await expect(b.page.locator('.brand-name-text')).toHaveText('HTTP同步标题');

    // 错误 Token 给出清晰提示
    await a.page.getByTestId('sync-token').fill('wrong-token');
    await a.page.getByTestId('sync-save').click();
    await expect(a.page.locator('.toast').filter({ hasText: '同步配置已保存' }).last()).toBeVisible();
    const pullBad = a.page.waitForResponse((r) => r.url().includes('/api/sync/pull'));
    await a.page.getByTestId('sync-now').click();
    await pullBad;
    await expect(a.page.getByTestId('sync-status')).toContainText('鉴权失败');
  } finally {
    await a.ctx.close();
    await b.ctx.close();
  }
});

test('cloud sync alternatives: GitHub Gist provider fields, token validation and persistence', async ({ page }) => {
  await page.goto('/#/backup');
  const panel = page.getByTestId('sync-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('#sync-provider option')).toHaveCount(4);
  await page.getByTestId('sync-provider').selectOption('gist');
  await expect(page.getByTestId('sync-token')).toBeVisible();
  await expect(page.getByTestId('sync-gist-id')).toBeVisible();
  await expect(page.getByTestId('sync-url')).toHaveCount(0);

  // 未填写 Token 时保存配置给出校验提示
  await enableSync(page);
  await page.getByTestId('sync-save').click();
  await expect(page.locator('.toast').filter({ hasText: 'GitHub Token' }).last()).toBeVisible();

  await page.getByTestId('sync-token').fill('ghp_test_token');
  await page.getByTestId('sync-gist-id').fill('gist-123');
  await page.getByTestId('sync-save').click();
  await expect(page.locator('.toast').filter({ hasText: '同步配置已保存' }).last()).toBeVisible();

  // 刷新后保留同步方式与字段
  await page.reload();
  await expect(page.getByTestId('sync-provider')).toHaveValue('gist');
  await expect(page.getByTestId('sync-token')).toHaveValue('ghp_test_token');
  await expect(page.getByTestId('sync-gist-id')).toHaveValue('gist-123');
  // Token 不会写入业务数据备份
  const business = await page.evaluate(() => localStorage.getItem('gongzuo-shenghuo-app:v1') || '');
  expect(business).not.toContain('ghp_test_token');
});

test('cloud sync alternatives: manual sync code can be exported as a file and imported from a file', async ({ browser }, testInfo) => {
  const a = await newDesktopPage(browser);
  const b = await newDesktopPage(browser);
  try {
    await a.page.goto('/#/home');
    await setAppTitle(a.page, '文件同步标题');
    await a.page.goto('/#/backup');
    await expect(a.page.getByTestId('sync-panel')).toBeVisible();
    await a.page.getByTestId('sync-provider').selectOption('manual');

    // 设备 A：一键导出同步码文件（JSON）
    const [download] = await Promise.all([
      a.page.waitForEvent('download'),
      a.page.getByTestId('sync-code-export').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^daigan-sync-code-\d{8}-\d{6}\.json$/);
    const filePath = testInfo.outputPath('pc-sync-code.json');
    await download.saveAs(filePath);
    await expect(a.page.locator('.toast').filter({ hasText: '已导出同步码文件' }).last()).toBeVisible();
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    expect(parsed.format).toBe('game-boosting-personal-backend-sync');
    expect(parsed.data.settings.appTitle).toBe('文件同步标题');
    expect(await a.page.getByTestId('sync-code').inputValue()).toContain('文件同步标题');

    // 设备 B：通过文件选择器一键导入同步码文件
    await b.page.goto('/#/backup');
    await b.page.getByTestId('sync-provider').selectOption('manual');
    await b.page.getByTestId('sync-code-file-input').setInputFiles(filePath);
    await expect(b.page.locator('.toast').filter({ hasText: '已导入同步码数据' }).last()).toBeVisible();
    await expect(b.page.locator('.brand-name-text')).toHaveText('文件同步标题');
    expect(await b.page.getByTestId('sync-code').inputValue()).toContain('文件同步标题');

    // 无效文件给出错误提示且不改动本机数据
    const badPath = testInfo.outputPath('bad-sync-code.json');
    fs.writeFileSync(badPath, 'not-json-content', 'utf-8');
    await b.page.getByTestId('sync-code-file-input').setInputFiles(badPath);
    await expect(b.page.locator('.toast').filter({ hasText: '同步码格式不正确' }).last()).toBeVisible();
    await expect(b.page.locator('.brand-name-text')).toHaveText('文件同步标题');
  } finally {
    await a.ctx.close();
    await b.ctx.close();
  }
});
