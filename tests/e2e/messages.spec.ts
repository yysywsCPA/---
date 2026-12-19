import { test, expect } from '@playwright/test';
import { addManualMessage, confirmDialogAction, navTo } from './helpers';

test('messages: paste recognition, entry, filters, status, pin, edit, delete', async ({ page }) => {
  await page.goto('/#/messages');
  await expect(page.locator('.inbox-panel')).toContainText('收件箱还没有消息');

  // paste recognition
  await page.locator('.topbar').getByRole('button', { name: '手动录入消息' }).click();
  let modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  await modal.locator('#msg-paste').fill('第一行标题\n第二行详细内容');
  await modal.getByRole('button', { name: '识别填入' }).click();
  await expect(modal.locator('#msg-title')).toHaveValue('第一行标题');
  await expect(modal.locator('#msg-content')).toHaveValue('第一行标题\n第二行详细内容');
  await expect(modal.getByRole('button', { name: '粘贴', exact: true })).toHaveClass(/segmented-active/);
  await modal.getByRole('button', { name: '保存消息' }).click();
  await expect(modal).toBeHidden();

  await addManualMessage(page, { title: 'B站消息A', content: '请查看这条消息' });
  await expect(page.locator('.msg-row')).toHaveCount(2);

  // source filter
  await page.getByLabel('按来源筛选').selectOption('paste');
  await expect(page.locator('.msg-row')).toHaveCount(1);
  await expect(page.locator('.msg-row')).toContainText('第一行标题');
  await page.locator('.inbox-panel').getByRole('button', { name: '清空筛选' }).first().click();
  await expect(page.locator('.msg-row')).toHaveCount(2);

  // platform filter -> empty state
  await page.getByLabel('按平台筛选').selectOption({ label: '闲鱼' });
  await expect(page.locator('.msg-row')).toHaveCount(0);
  await expect(page.locator('.inbox-panel')).toContainText('筛选无结果');
  await page.locator('.inbox-panel').getByRole('button', { name: '清空筛选' }).last().click();
  await expect(page.locator('.msg-row')).toHaveCount(2);

  // keyword search
  const search = page.getByLabel('搜索消息');
  await search.fill('详细内容');
  await expect(page.locator('.msg-row')).toHaveCount(1);
  await search.fill('不存在的内容');
  await expect(page.locator('.inbox-panel')).toContainText('筛选无结果');
  await search.fill('');
  await expect(page.locator('.msg-row')).toHaveCount(2);

  // mark read + read filter
  const rowB = page.locator('.msg-row', { hasText: 'B站消息A' });
  await expect(rowB.locator('.msg-meta')).toContainText('未读');
  await rowB.getByRole('button', { name: '标为已读' }).click();
  await expect(rowB.getByRole('button', { name: '标为未读' })).toBeVisible();
  await expect(rowB.locator('.msg-meta')).not.toContainText('未读');
  await page.getByRole('group', { name: '阅读状态' }).getByRole('button', { name: '已读' }).click();
  await expect(page.locator('.msg-row')).toHaveCount(1);
  await expect(page.locator('.msg-row')).toContainText('B站消息A');
  await page.getByRole('group', { name: '阅读状态' }).getByRole('button', { name: '全部' }).click();
  await expect(page.locator('.msg-row')).toHaveCount(2);

  // pin + filter
  const rowPaste = page.locator('.msg-row', { hasText: '第一行标题' });
  await rowPaste.getByRole('button', { name: '置顶', exact: true }).click();
  await expect(rowPaste.locator('.msg-meta')).toContainText('置顶');
  await page.getByRole('button', { name: '仅置顶' }).click();
  await expect(page.locator('.msg-row')).toHaveCount(1);
  await expect(page.locator('.msg-row')).toContainText('第一行标题');
  await page.locator('.inbox-panel').getByRole('button', { name: '清空筛选' }).first().click();
  await expect(page.locator('.msg-row')).toHaveCount(2);

  // detail drawer + edit
  await page.locator('.msg-row', { hasText: '第一行标题' }).locator('.msg-row-main').click();
  const drawer = page.locator('.drawer');
  await expect(drawer).toBeVisible();
  await expect(page.getByTestId('msg-full-content')).toContainText('第二行详细内容');
  await expect(drawer.locator('.row').first()).toContainText('粘贴');
  await drawer.getByRole('button', { name: '编辑' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#msg-title')).toHaveValue('第一行标题');
  await modal.locator('#msg-title').fill('已编辑标题');
  await modal.getByRole('button', { name: '保存修改' }).click();
  await expect(modal).toBeHidden();
  await expect(drawer.locator('.msg-detail-title')).toHaveText('已编辑标题');
  await drawer.locator('.drawer-head').getByRole('button', { name: '关闭' }).click();
  await expect(drawer).toBeHidden();

  // delete with confirmation (cancel then confirm)
  const rowEdited = page.locator('.msg-row', { hasText: '已编辑标题' });
  await rowEdited.getByRole('button', { name: '删除消息' }).click();
  await page.locator('.confirm-card').getByRole('button', { name: '取消' }).click();
  await expect(rowEdited).toBeVisible();
  await rowEdited.getByRole('button', { name: '删除消息' }).click();
  await confirmDialogAction(page, '确认删除');
  await expect(page.locator('.msg-row')).toHaveCount(1);
  await expect(page.locator('.msg-row')).toContainText('B站消息A');
});

test('platform manager: add, edit, disable, enable, delete and keep messages as unknown platform', async ({ page }) => {
  await page.goto('/#/messages');
  await page.locator('.page-head').getByRole('button', { name: '管理平台' }).click();
  let drawer = page.locator('.drawer');
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('.platform-manager-row')).toHaveCount(3);

  // add custom platform
  await drawer.getByRole('button', { name: '添加平台' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#platform-name').fill('测试平台');
  await modal.locator('#platform-url').fill('https://example.com/notifications');
  await modal.getByRole('button', { name: '新标签跳转' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  let row = drawer.locator('.platform-manager-row', { hasText: '测试平台' });
  await expect(row).toBeVisible();
  await expect(row).toContainText('新标签跳转');
  await expect(row).toContainText('https://example.com/notifications');

  // duplicate / invalid validation in form
  await drawer.getByRole('button', { name: '添加平台' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#platform-name').fill('测试平台');
  await modal.locator('#platform-url').fill('not-a-url');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal.locator('.field-error').first()).toBeVisible();
  await modal.locator('#platform-name').fill('无效地址平台');
  await modal.locator('#platform-url').fill('not-a-url');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal.locator('.field-error').first()).toContainText('http');
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // disable
  await row.getByRole('switch', { name: '启用平台 测试平台' }).click();
  await expect(row).toContainText('已停用');
  await drawer.locator('.drawer-head').getByRole('button', { name: '关闭' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.locator('.platform-pill', { hasText: '测试平台' })).toHaveCount(0);

  // re-enable + rename
  await page.locator('.page-head').getByRole('button', { name: '管理平台' }).click();
  drawer = page.locator('.drawer');
  row = drawer.locator('.platform-manager-row', { hasText: '测试平台' });
  await row.getByRole('switch', { name: '启用平台 测试平台' }).click();
  await expect(row.locator('.badge', { hasText: '已停用' })).toHaveCount(0);
  await drawer.getByRole('button', { name: '编辑平台 测试平台' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#platform-name')).toHaveValue('测试平台');
  await modal.locator('#platform-name').fill('测试平台2');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(drawer.locator('.platform-manager-row', { hasText: '测试平台2' })).toBeVisible();
  await drawer.locator('.drawer-head').getByRole('button', { name: '关闭' }).click();

  // add message on B站 then delete B站
  await addManualMessage(page, { title: '删除平台保留', content: '平台删除后这条消息应该还在', platformLabel: 'B站' });
  await page.locator('.page-head').getByRole('button', { name: '管理平台' }).click();
  drawer = page.locator('.drawer');
  const bRow = drawer.locator('.platform-manager-row', { hasText: 'B站' });
  await bRow.getByRole('button', { name: '删除平台 B站' }).click();
  const confirm = page.locator('.confirm-card');
  await expect(confirm).toContainText('1 条消息');
  await confirm.getByRole('button', { name: '确认删除' }).click();
  await expect(confirm).toBeHidden();
  await expect(drawer.locator('.platform-manager-row', { hasText: 'B站' })).toHaveCount(0);

  await drawer.locator('.platform-manager-row', { hasText: '测试平台2' }).getByRole('button', { name: '删除平台 测试平台2' }).click();
  await confirmDialogAction(page, '确认删除');
  await drawer.locator('.drawer-head').getByRole('button', { name: '关闭' }).click();
  await expect(drawer).toBeHidden();

  await expect(page.locator('.platform-pill', { hasText: 'B站' })).toHaveCount(0);
  const msgRow = page.locator('.msg-row', { hasText: '删除平台保留' });
  await expect(msgRow).toBeVisible();
  await expect(msgRow.locator('.msg-platform')).toHaveText('B站');
  await page.getByLabel('按平台筛选').selectOption({ label: '未知平台' });
  await expect(page.locator('.msg-row')).toHaveCount(1);
  await expect(page.locator('.msg-row')).toContainText('删除平台保留');
});

test('embedded web panel opens, falls back when blocked, and never freezes the app', async ({ page }) => {
  await page.goto('/#/messages');

  // open B站 embedded panel from platform pill
  await page.locator('.platform-pill', { hasText: 'B站' }).click();
  let panel = page.getByTestId('web-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('iframe')).toHaveAttribute('src', 'https://message.bilibili.com/');
  await expect(panel.locator('.web-notice')).toContainText('无法自动读取');
  // panel is opaque via computed style
  const bg = await panel.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe('rgb(255, 255, 255)');
  await panel.getByRole('button', { name: '关闭网页面板' }).click();
  await expect(panel).toHaveCount(0);

  // jump to original platform from a message row
  await addManualMessage(page, { title: '跳转测试', content: '跳转内容' });
  await page.locator('.msg-row', { hasText: '跳转测试' }).getByRole('button', { name: '跳转原平台' }).click();
  panel = page.getByTestId('web-panel');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: '关闭网页面板' }).click();

  // add a non-routable embed platform; expect fallback after timeout, app remains interactive
  await page.locator('.platform-pill-add').click();
  const modal = page.locator('.modal-card');
  await modal.locator('#platform-name').fill('受限站点');
  await modal.locator('#platform-url').fill('http://127.0.0.1:1/');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await page.locator('.platform-pill', { hasText: '受限站点' }).click();
  panel = page.getByTestId('web-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('web-fallback')).toBeVisible({ timeout: 12_000 });
  await expect(page.getByTestId('web-fallback')).toContainText('页面无法在 App 内打开');
  await expect(page.getByTestId('web-fallback').getByRole('button', { name: '用浏览器打开' })).toBeVisible();
  await expect(page.getByTestId('web-fallback').getByRole('button', { name: '手动录入消息' })).toBeVisible();
  // manual entry button opens the message form pre-selected to this platform
  await page.getByTestId('web-fallback').getByRole('button', { name: '手动录入消息' }).click();
  await expect(page.locator('.modal-card #msg-platform')).toHaveValue(/.+/);
  await page.locator('.modal-card').getByRole('button', { name: '取消' }).click();
  await panel.getByRole('button', { name: '关闭网页面板' }).click();
  await navTo(page, '首页');
  await expect(page.locator('.topbar-title')).toHaveText('首页');
});
