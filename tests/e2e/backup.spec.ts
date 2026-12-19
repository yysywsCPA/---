import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { addManualMessage, createFreeOrder, navTo } from './helpers';

test('backup: stats, export, confirm overwrite, import restore, invalid file protection', async ({ page }, testInfo) => {
  await page.goto('/#/backup');
  await expect(page.locator('.reminder-card')).toContainText('清理浏览器数据前，请先导出备份');
  await expect(page.locator('.reminder-card')).toContainText('不会上传云端');
  await expect(page.getByTestId('stat-messages')).toHaveText('0');
  await expect(page.getByTestId('stat-orders')).toHaveText('0');
  await expect(page.getByTestId('stat-games')).toHaveText('1');
  await expect(page.getByTestId('stat-items')).toHaveText('20');
  await expect(page.getByTestId('last-backup-time')).toHaveText('暂无');
  await expect(page.locator('.backup-grid')).toContainText('备份包含');

  // create data: one message, one order
  await addManualMessage(page, { title: '备份测试消息', content: '需要一起备份的消息内容' });
  await createFreeOrder(page, '备份客户');
  await navTo(page, '数据备份');
  await expect(page.getByTestId('stat-messages')).toHaveText('1');
  await expect(page.getByTestId('stat-orders')).toHaveText('1');
  await expect(page.getByTestId('stat-games')).toHaveText('1');
  await expect(page.getByTestId('stat-items')).toHaveText('20');

  // export
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出本地备份' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^work-life-backup-\d{8}-\d{6}\.json$/);
  const backupPath = testInfo.outputPath('backup.json');
  await download.saveAs(backupPath);
  await expect(page.locator('.toast').last()).toContainText('已导出备份');
  await expect(page.getByTestId('last-backup-time')).not.toHaveText('暂无');

  const exported = JSON.parse(fs.readFileSync(backupPath, 'utf-8'));
  expect(exported.app).toBe('work-life-app');
  expect(exported.schemaVersion).toBe(1);
  expect(exported.exportedAt).toBeTruthy();
  expect(exported.data.messages).toHaveLength(1);
  expect(exported.data.messages[0].title).toBe('备份测试消息');
  expect(exported.data.orders).toHaveLength(1);
  expect(exported.data.orders[0].customerName).toBe('备份客户');
  expect(exported.data.platforms).toHaveLength(3);
  expect(exported.data.games[0].name).toBe('终末地');
  expect(exported.data.items).toHaveLength(20);
  expect(exported.data.meta.lastBackupAt).toBeNull();

  // simulate cleared browser data
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stat-messages')).toHaveText('0');
  await expect(page.getByTestId('stat-orders')).toHaveText('0');
  await expect(page.getByTestId('last-backup-time')).toHaveText('暂无');

  // import cancel: no change
  const fileInput = page.getByTestId('backup-file-input');
  await fileInput.setInputFiles(backupPath);
  const confirm = page.locator('.confirm-card');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('导入备份并覆盖当前数据');
  await expect(confirm).toContainText('会覆盖当前全部本地数据');
  await expect(confirm).toContainText('消息 1 条');
  await expect(confirm).toContainText('订单 1 单');
  await confirm.getByRole('button', { name: '取消' }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId('stat-messages')).toHaveText('0');
  await expect(page.getByTestId('stat-orders')).toHaveText('0');

  // invalid file: error toast, data untouched, no confirm dialog
  const badPath = testInfo.outputPath('bad-backup.json');
  fs.writeFileSync(badPath, '{ "app": "work-life-app", "schemaVersion": 1, "exportedAt": "x", "data": { broken }', 'utf-8');
  await fileInput.setInputFiles(badPath);
  await expect(page.locator('.toast', { hasText: '导入失败' }).last()).toBeVisible();
  await expect(page.locator('.confirm-card')).toHaveCount(0);
  await expect(page.getByTestId('stat-messages')).toHaveText('0');
  await expect(page.getByTestId('stat-orders')).toHaveText('0');

  const badRefPath = testInfo.outputPath('bad-ref-backup.json');
  const badRef = JSON.parse(fs.readFileSync(backupPath, 'utf-8'));
  badRef.data.groups[0].gameId = 'missing-game-id';
  fs.writeFileSync(badRefPath, JSON.stringify(badRef), 'utf-8');
  await fileInput.setInputFiles(badRefPath);
  await expect(page.locator('.toast', { hasText: '导入失败' }).last()).toBeVisible();
  await expect(page.getByTestId('stat-messages')).toHaveText('0');

  // import with confirmation: restores everything and refreshes
  await fileInput.setInputFiles(backupPath);
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '确认覆盖并导入' }).click();
  await expect(confirm).toBeHidden();
  await expect(page.locator('.toast').last()).toContainText('备份导入成功');
  await expect(page.getByTestId('stat-messages')).toHaveText('1');
  await expect(page.getByTestId('stat-orders')).toHaveText('1');
  await expect(page.getByTestId('stat-games')).toHaveText('1');
  await expect(page.getByTestId('stat-items')).toHaveText('20');
  await expect(page.getByTestId('last-backup-time')).toHaveText('暂无');

  await navTo(page, '首页');
  await expect(page.getByTestId('home-messages')).toContainText('备份测试消息');
  await expect(page.getByTestId('home-tasks')).toContainText('备份客户');

  // imported data is persisted
  await page.reload();
  await expect(page.getByTestId('home-messages')).toContainText('备份测试消息');
  await expect(page.getByTestId('home-tasks')).toContainText('备份客户');
  await navTo(page, '数据备份');
  await expect(page.getByTestId('stat-messages')).toHaveText('1');
  await expect(page.getByTestId('stat-orders')).toHaveText('1');
});
