import { test, expect } from '@playwright/test';

test('project title: default 游戏代肝个人后台, editable from top-left, persisted across reload and new page', async ({ page, context }) => {
  await page.goto('/');
  const titleButton = page.getByTestId('app-title-button');
  await expect(titleButton).toContainText('游戏代肝个人后台');
  await expect(page.locator('.brand-name')).toHaveText(/游戏代肝个人后台/);
  expect(await page.title()).toContain('游戏代肝个人后台');

  // cancel with Esc keeps the previous title
  await titleButton.click();
  const input = page.getByTestId('app-title-input');
  await expect(input).toBeVisible();
  await expect(input).toHaveValue('游戏代肝个人后台');
  await expect(input).toHaveAttribute('maxLength', '30');
  await input.fill('临时标题');
  await input.press('Escape');
  await expect(page.getByTestId('app-title-button')).toContainText('游戏代肝个人后台');

  // empty title is rejected with a clear toast
  await page.getByTestId('app-title-button').click();
  await input.fill('   ');
  await input.press('Enter');
  await expect(page.locator('.toast').last()).toContainText('项目标题不能为空');
  await expect(page.getByTestId('app-title-input')).toBeVisible();
  await input.fill('我的代肝工作台');
  await input.press('Enter');
  await expect(page.getByTestId('app-title-button')).toContainText('我的代肝工作台');
  await expect(page.locator('.toast').last()).toContainText('项目标题已更新');
  expect(await page.title()).toContain('我的代肝工作台');

  // persists across reload and a new page in the same browser profile
  await page.reload();
  await expect(page.getByTestId('app-title-button')).toContainText('我的代肝工作台');
  expect(await page.title()).toContain('我的代肝工作台');
  const page2 = await context.newPage();
  await page2.goto('/');
  await expect(page2.getByTestId('app-title-button')).toContainText('我的代肝工作台');
  expect(await page2.title()).toContain('我的代肝工作台');
  await page2.close();

  // save via the ✓ button
  await page.getByTestId('app-title-button').click();
  await page.getByTestId('app-title-input').fill('代肝后台 2026');
  await page.getByRole('button', { name: '保存项目标题' }).click();
  await expect(page.getByTestId('app-title-button')).toContainText('代肝后台 2026');
  await expect(page.locator('.brand-sub')).toHaveText('本地专属工作台');

  // persisted in stored settings
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('gongzuo-shenghuo-app:v1') || '{}'));
  expect(stored.data.settings.appTitle).toBe('代肝后台 2026');
});
