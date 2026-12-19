import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('auto read: local reader extracts notifications from a platform page, adds them as web messages and dedupes', async ({ page }) => {
  await page.goto('/#/messages');
  await page.locator('.platform-pill-add').click();
  let modal = page.locator('.modal-card');
  await modal.locator('#platform-name').fill('自动读取测试');
  await modal.locator('#platform-url').fill('http://127.0.0.1:4180/__fixture/notifications');
  await modal.locator('#platform-reader-url').fill('http://127.0.0.1:4180/__fixture/notifications');
  await modal.locator('.reader-advanced summary').click();
  await modal.locator('#reader-item-selector').fill('.notice-item');
  await modal.locator('#reader-title-selector').fill('.notice-title');
  await modal.locator('#reader-content-selector').fill('.notice-content');
  await modal.locator('#reader-link-selector').fill('.notice-link');
  await modal.locator('#reader-time-selector').fill('.notice-time');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  // platform manager shows the automatic-read badge
  await page.locator('.page-head').getByRole('button', { name: '管理平台' }).click();
  const drawer = page.locator('.drawer');
  await expect(drawer.locator('.platform-manager-row', { hasText: '自动读取测试' })).toContainText('自动读取');
  await drawer.locator('.drawer-head').getByRole('button', { name: '关闭' }).click();
  await expect(drawer).toBeHidden();

  // auto read modal
  await page.locator('.page-head').getByRole('button', { name: '自动读取通知' }).click();
  let autoModal = page.locator('.modal-card');
  await expect(autoModal.locator('.modal-title')).toHaveText('自动读取通知');
  const row = autoModal.locator('[data-testid="autoread-row"]', { hasText: '自动读取测试' });
  await expect(row).toBeVisible();
  await expect(row).toContainText('自定义提取规则');
  await expect(row).toContainText('http://127.0.0.1:4180/__fixture/notifications');
  await row.getByRole('button', { name: '读取通知' }).click();
  await expect(row.getByTestId('autoread-status')).toContainText('已读取 2 条通知，新增 2 条', { timeout: 20_000 });
  await expect(page.locator('.toast').last()).toContainText('已读取 2 条通知，新增 2 条');
  await autoModal.getByRole('button', { name: '完成' }).click();
  await expect(autoModal).toBeHidden();

  await expect(page.locator('.msg-row')).toHaveCount(2);
  const row1 = page.locator('.msg-row', { hasText: '新订单通知' });
  const row2 = page.locator('.msg-row', { hasText: '售后回复通知' });
  await expect(row1).toContainText('网页读取');
  await expect(row1).toContainText('自动读取测试');
  await expect(row1).toContainText('客户咨询了终末地托管服务');
  await expect(row2).toContainText('网页读取');
  await expect(row2).toContainText('客户回复：好的，晚上开始代肝。');

  // detail shows source URL resolved from the page link and original received time
  await row1.locator('.msg-row-main').click();
  const detail = page.locator('.drawer');
  await expect(detail).toBeVisible();
  await expect(page.getByTestId('msg-full-content')).toContainText('客户咨询了终末地托管服务');
  await expect(detail.locator('.row').first()).toContainText('网页读取');
  await detail.getByRole('link').filter({ hasText: 'http://127.0.0.1:4180/messages/101' }).waitFor();
  await detail.locator('.drawer-head').getByRole('button', { name: '关闭' }).click();
  await expect(detail).toBeHidden();

  // read again: duplicates are skipped, count unchanged
  await page.locator('.page-head').getByRole('button', { name: '自动读取通知' }).click();
  autoModal = page.locator('.modal-card');
  const rowAgain = autoModal.locator('[data-testid="autoread-row"]', { hasText: '自动读取测试' });
  await rowAgain.getByRole('button', { name: '读取通知' }).click();
  await expect(rowAgain.getByTestId('autoread-status')).toContainText('没有新通知', { timeout: 20_000 });
  await expect(rowAgain.getByTestId('autoread-status')).toContainText('跳过重复 2 条');
  await autoModal.getByRole('button', { name: '完成' }).click();
  await expect(page.locator('.msg-row')).toHaveCount(2);

  // home shows the auto-read notifications as unread/pending
  await navTo(page, '首页');
  await expect(page.getByTestId('home-messages')).toContainText('新订单通知');
  await expect(page.getByTestId('home-messages')).toContainText('售后回复通知');
  await expect(page.getByTestId('home-messages')).toContainText('2 条待关注');
});
