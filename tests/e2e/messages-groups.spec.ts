import { test, expect } from '@playwright/test';
import { addManualMessage } from './helpers';

test('messages: existing platforms are grouped with their messages, collapsible headers and live counts', async ({ page }) => {
  await page.goto('/#/messages');
  await addManualMessage(page, { title: 'B站订单通知', content: 'B站的第一条消息', platformLabel: 'B站' });
  await addManualMessage(page, { title: '闲鱼买家咨询', content: '闲鱼的消息内容', platformLabel: '闲鱼' });
  await addManualMessage(page, { title: 'B站售后消息', content: 'B站的第二条消息', platformLabel: 'B站' });

  const groups = page.locator('.msg-group');
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0).locator('.msg-group-name')).toHaveText('B站');
  await expect(groups.nth(1).locator('.msg-group-name')).toHaveText('闲鱼');

  // every message appears in its own platform group
  const biliGroup = groups.nth(0);
  const xianyuGroup = groups.nth(1);
  await expect(biliGroup.locator('.msg-row')).toHaveCount(2);
  await expect(biliGroup).toContainText('B站订单通知');
  await expect(biliGroup).toContainText('B站售后消息');
  await expect(biliGroup).not.toContainText('闲鱼买家咨询');
  await expect(xianyuGroup.locator('.msg-row')).toHaveCount(1);
  await expect(xianyuGroup).toContainText('闲鱼买家咨询');
  await expect(xianyuGroup).not.toContainText('B站订单通知');

  // group headers show totals and unread / pending counts
  const biliHead = biliGroup.locator('.msg-group-head');
  const xianyuHead = xianyuGroup.locator('.msg-group-head');
  await expect(biliHead).toContainText('2 条');
  await expect(biliHead).toContainText('2 未读');
  await expect(biliHead).toContainText('2 待处理');
  await expect(xianyuHead).toContainText('1 条');
  await expect(xianyuHead).toContainText('1 未读');
  await expect(xianyuHead).toContainText('1 待处理');

  // collapse / expand B站 group; 闲鱼 group is unaffected
  await biliGroup.getByRole('button', { name: '收起平台分组 B站' }).click();
  await expect(biliGroup.locator('.msg-row')).toHaveCount(0);
  await expect(xianyuGroup.locator('.msg-row')).toHaveCount(1);
  await expect(biliGroup.getByRole('button', { name: '展开平台分组 B站' })).toHaveAttribute('aria-expanded', 'false');
  await biliGroup.getByRole('button', { name: '展开平台分组 B站' }).click();
  await expect(biliGroup.locator('.msg-row')).toHaveCount(2);

  // marking a message read / handled updates that group's header counts
  const row = biliGroup.locator('.msg-row', { hasText: 'B站订单通知' });
  await row.getByRole('button', { name: '标为已读' }).click();
  await expect(biliHead).toContainText('1 未读');
  await row.getByRole('button', { name: '标为已处理' }).click();
  await expect(biliHead).toContainText('1 待处理');

  // search only shows the matching platform group
  const search = page.getByLabel('搜索消息');
  await search.fill('闲鱼买家');
  await expect(groups).toHaveCount(1);
  await expect(groups.first().locator('.msg-group-name')).toHaveText('闲鱼');
  await expect(groups.first()).toContainText('闲鱼买家咨询');
  await search.fill('');
  await expect(groups).toHaveCount(2);

  // platform filter shows only that platform's group; clearing brings both back
  await page.getByLabel('按平台筛选').selectOption({ label: '闲鱼' });
  await expect(groups).toHaveCount(1);
  await expect(groups.first().locator('.msg-group-name')).toHaveText('闲鱼');
  await page.locator('.inbox-panel').getByRole('button', { name: '清空筛选' }).first().click();
  await expect(groups).toHaveCount(2);
});
