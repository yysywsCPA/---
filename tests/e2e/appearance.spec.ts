import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('appearance settings: background color and custom background image can be changed, persisted and reset', async ({ page }, testInfo) => {
  await page.goto('/#/backup');
  const panel = page.getByTestId('appearance-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('外观设置');
  const bg = page.locator('.app-bg');
  const bgStyle = async () => {
    return await bg.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { image: cs.backgroundImage, color: cs.backgroundColor, size: cs.backgroundSize };
    });
  };

  // 1) 默认背景：CSS 渐变，无自定义颜色 / 图片
  await expect(page.getByTestId('appearance-current')).toHaveText('默认渐变背景');
  let style = await bgStyle();
  expect(style.image).toContain('radial-gradient');

  // 2) 点击预设颜色「薄荷绿」：背景变为纯色
  await panel.getByRole('button', { name: '背景颜色 薄荷绿' }).click();
  await expect(page.locator('.toast').last()).toContainText('背景颜色已更新');
  await expect(page.getByTestId('appearance-current')).toHaveText('纯色 #dcfce7');
  await expect(panel.getByRole('button', { name: '背景颜色 薄荷绿' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await bgStyle()).color).toBe('rgb(220, 252, 231)');
  style = await bgStyle();
  expect(style.image).toBe('none');

  // 3) 自定义颜色选择器：设置为 #112233
  await page.getByTestId('bg-color-input').fill('#112233');
  await expect(page.getByTestId('appearance-current')).toHaveText('纯色 #112233');
  await expect.poll(async () => (await bgStyle()).color).toBe('rgb(17, 34, 51)');

  // 4) 刷新与其他页面均保留背景颜色
  await page.reload();
  await expect(page.getByTestId('appearance-current')).toHaveText('纯色 #112233');
  await expect.poll(async () => (await bgStyle()).color).toBe('rgb(17, 34, 51)');
  await page.locator('.nav-item', { hasText: '首页' }).click();
  await expect(page.locator('[data-testid="home-page"]')).toBeVisible();
  expect((await bgStyle()).color).toBe('rgb(17, 34, 51)');

  // 5) 上传自定义背景图片：优先显示图片并铺满屏幕
  const imgPath = testInfo.outputPath('bg.png');
  fs.writeFileSync(imgPath, Buffer.from(PNG_BASE64, 'base64'));
  await page.goto('/#/backup');
  await page.getByTestId('bg-image-file').setInputFiles(imgPath);
  await expect(page.locator('.toast').last()).toContainText('背景图片已更新');
  await expect(page.getByTestId('appearance-current')).toHaveText('自定义背景图片');
  await expect(page.getByTestId('appearance-image-preview')).toBeVisible();
  await expect.poll(async () => (await bgStyle()).image).toContain('data:image/');
  style = await bgStyle();
  expect(style.size).toBe('cover');
  // 背景图片随本地数据保存，刷新后仍生效
  await page.reload();
  await expect(page.getByTestId('appearance-current')).toHaveText('自定义背景图片');
  expect((await bgStyle()).image).toContain('data:image/');

  // 6) 移除背景图片：回退到之前设置的背景颜色
  await panel.getByRole('button', { name: '移除背景图' }).click();
  await expect(page.locator('.toast').last()).toContainText('已移除背景图片');
  await expect(page.getByTestId('appearance-current')).toHaveText('纯色 #112233');
  await expect.poll(async () => (await bgStyle()).color).toBe('rgb(17, 34, 51)');
  expect((await bgStyle()).image).toBe('none');

  // 7) 恢复默认背景：回到 CSS 渐变背景并持久化
  await panel.getByRole('button', { name: '恢复默认背景' }).click();
  await expect(page.locator('.toast').last()).toContainText('已恢复默认背景');
  await expect(page.getByTestId('appearance-current')).toHaveText('默认渐变背景');
  await expect.poll(async () => (await bgStyle()).image).toContain('radial-gradient');
  await page.reload();
  await expect(page.getByTestId('appearance-current')).toHaveText('默认渐变背景');
});
