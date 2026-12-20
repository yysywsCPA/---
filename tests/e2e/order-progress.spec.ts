import fs from 'node:fs';
import { test, expect } from '@playwright/test';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test('order progress: confirm items one by one, confirm daily hosting completion and attach image proofs', async ({ page }, testInfo) => {
  const pngPath = testInfo.outputPath('proof.png');
  fs.writeFileSync(pngPath, Buffer.from(PNG_BASE64, 'base64'));

  // 创建包含托管项目 + 普通项目的订单
  await page.goto('/#/orders/new');
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('进度客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  await picker.locator('.picker-item', { hasText: '普托' }).locator('input[type=checkbox]').check();
  await picker.locator('.picker-item', { hasText: '基建毕业蓝图' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');

  // 1) 子项/项目逐项确认完成
  const progress = page.getByTestId('order-progress');
  await expect(progress).toContainText('已完成 0 / 2 项');
  const putuoCheck = progress.getByRole('checkbox', { name: '确认完成 普托' });
  const blueprintCheck = progress.getByRole('checkbox', { name: '确认完成 基建毕业蓝图' });
  await expect(putuoCheck).toHaveAttribute('aria-checked', 'false');
  await putuoCheck.click();
  await expect(putuoCheck).toHaveAttribute('aria-checked', 'true');
  await expect(progress).toContainText('已完成 1 / 2 项');
  await expect(progress.getByRole('progressbar', { name: '任务完成进度' })).toHaveAttribute('aria-valuenow', '50');
  await blueprintCheck.click();
  await expect(progress).toContainText('已完成 2 / 2 项');
  await expect(progress.getByRole('progressbar', { name: '任务完成进度' })).toHaveAttribute('aria-valuenow', '100');
  // 再次点击取消完成
  await blueprintCheck.click();
  await expect(progress).toContainText('已完成 1 / 2 项');
  await expect(blueprintCheck).toHaveAttribute('aria-checked', 'false');

  // 2) 为已确认项目导入图片凭证
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    progress.getByRole('button', { name: '添加凭证 普托' }).click(),
  ]);
  await chooser.setFiles(pngPath);
  await expect(page.locator('.toast').filter({ hasText: '已添加 1 张完成凭证' }).last()).toBeVisible();
  const proofImg = progress.locator('img[alt="普托 完成凭证 1"]');
  await expect(proofImg).toBeVisible();
  await expect(proofImg).toHaveAttribute('src', /^data:image\/(jpeg|png)/);

  // 3) 托管每日确认（今天确认一次）+ 当日凭证
  const daily = page.getByTestId('hosting-daily');
  await expect(daily).toBeVisible();
  await expect(daily).toContainText('已确认 0 天');
  await expect(page.getByTestId('hosting-today')).toContainText('今日托管');
  await page.getByTestId('hosting-confirm-today').click();
  await expect(page.locator('.toast').filter({ hasText: '今日托管已完成确认' }).last()).toBeVisible();
  await expect(page.getByTestId('hosting-today')).toContainText('已确认完成');
  await expect(daily).toContainText('已确认 1 天');
  await expect(page.getByTestId('hosting-confirm-today')).toHaveCount(0);

  const [chooser2] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '添加今日托管凭证' }).click(),
  ]);
  await chooser2.setFiles(pngPath);
  const hostProofImg = page.locator('img[alt="今日托管凭证 1"]');
  await expect(hostProofImg).toBeVisible();
  await expect(hostProofImg).toHaveAttribute('src', /^data:image\/(jpeg|png)/);

  // 4) 刷新后完成状态、托管确认与凭证图片均保留
  await page.reload();
  await expect(page.getByTestId('order-progress')).toContainText('已完成 1 / 2 项');
  await expect(page.getByRole('checkbox', { name: '确认完成 普托' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('img[alt="普托 完成凭证 1"]')).toBeVisible();
  await expect(page.getByTestId('hosting-today')).toContainText('已确认完成');
  await expect(page.locator('img[alt="今日托管凭证 1"]')).toBeVisible();

  // 5) 删除凭证、取消今日确认
  await page.getByRole('button', { name: '删除托管凭证 1' }).click();
  await expect(page.locator('img[alt="今日托管凭证 1"]')).toHaveCount(0);
  await page.getByTestId('hosting-today').getByRole('button', { name: '取消确认' }).click();
  const confirm = page.locator('.confirm-card');
  await expect(confirm).toContainText('取消今日托管确认');
  await confirm.getByRole('button', { name: '取消确认' }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId('hosting-today')).not.toContainText('已确认完成');
  await expect(page.getByTestId('hosting-confirm-today')).toBeVisible();
  await expect(page.getByTestId('hosting-daily')).toContainText('已确认 0 天');

  // 6) 本机存储中记录了完成状态、凭证与托管确认历史
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('gongzuo-shenghuo-app:v1') || '{}'));
  const order = stored.data.orders[0];
  expect(order.items.find((it: { name: string }) => it.name === '普托')).toMatchObject({ completed: true });
  expect(order.items.find((it: { name: string }) => it.name === '普托').proofImages).toHaveLength(1);
  expect(order.items.find((it: { name: string }) => it.name === '基建毕业蓝图')).toMatchObject({ completed: false });
  expect(order.hostingLogs).toEqual([]);
});
