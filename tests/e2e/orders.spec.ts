import { test, expect } from '@playwright/test';
import { confirmDialogAction, navTo } from './helpers';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function ensureRangeItem(page: import('@playwright/test').Page) {
  await page.goto('/#/price');
  const taskGroup = page.locator('.group-card', { hasText: '任务' });
  await taskGroup.getByRole('button', { name: '添加项目' }).click();
  const modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('范围测试项');
  await modal.getByRole('button', { name: '范围价' }).click();
  await modal.locator('#item-min').fill('10');
  await modal.locator('#item-max').fill('30');
  await modal.locator('#item-unit').fill('个');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('.price-item-row', { hasText: '范围测试项' })).toContainText('¥10.00–¥30.00');
}

test('orders: create with fixed/range/free items, manual subtotal/total, snapshot, copy, complete and reopen', async ({ page }) => {
  await ensureRangeItem(page);
  await page.goto('/#/orders');
  await expect(page.locator('.content')).toContainText('还没有代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('新建订单');
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('测试客户');
  await page.locator('#order-note').fill('请晚上交付');

  // pick three items
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  await expect(picker.locator('.picker-group-head', { hasText: '托管' })).toBeVisible();
  await expect(picker.locator('.picker-item', { hasText: '普托' })).toContainText('¥0.00');
  await expect(picker.locator('.picker-item', { hasText: '范围测试项' })).toContainText('¥10.00–¥30.00');
  await picker.locator('.picker-item', { hasText: '普托' }).locator('input[type=checkbox]').check();
  await picker.locator('.picker-item', { hasText: '范围测试项' }).locator('input[type=checkbox]').check();
  await picker.locator('.picker-item', { hasText: '基建毕业蓝图' }).locator('input[type=checkbox]').check();
  await expect(picker.locator('.picker-foot-info')).toContainText('已选 3 项');
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();

  await expect(page.locator('.order-item-row')).toHaveCount(3);
  const puRow = page.locator('.order-item-row', { hasText: '普托' });
  const mainRow = page.locator('.order-item-row', { hasText: '范围测试项' });
  const freeRow = page.locator('.order-item-row', { hasText: '基建毕业蓝图' });
  await expect(mainRow).toContainText('未填实际价，按 ¥0.00 计');
  await expect(mainRow).toContainText('参考价 ¥10.00–¥30.00');
  await expect(freeRow).toContainText('免费');
  await expect(freeRow.locator('.oi-free-amount').first()).toHaveText('¥0.00');

  // 普托: qty 2, actual unit price 50 -> subtotal 100
  await page.getByLabel('普托 数量').fill('2');
  await page.getByLabel('普托 数量').press('Tab');
  await page.getByLabel('普托 实际单价').fill('50');
  await page.getByLabel('普托 实际单价').press('Tab');
  await expect(page.getByLabel('普托 小计')).toHaveValue('100.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥100.00');

  // 范围测试项: fill actual price 20 -> subtotal 20; warning disappears
  await page.getByLabel('范围测试项 实际单价').fill('20');
  await page.getByLabel('范围测试项 实际单价').press('Tab');
  await expect(page.getByLabel('范围测试项 小计')).toHaveValue('20.00');
  await expect(mainRow).not.toContainText('未填实际价');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥120.00');

  // free item quantity change stays 0
  await page.getByLabel('基建毕业蓝图 数量').fill('3');
  await page.getByLabel('基建毕业蓝图 数量').press('Tab');
  await expect(freeRow.locator('.oi-free-amount').first()).toHaveText('¥0.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥120.00');

  // rush fee & discount auto total
  await page.locator('#order-rush').fill('10');
  await page.locator('#order-rush').press('Tab');
  await page.locator('#order-discount').fill('5');
  await page.locator('#order-discount').press('Tab');
  await expect(page.getByTestId('summary-total')).toHaveText('¥125.00');

  // manual subtotal for 普托: 90 -> items 110, auto total 115
  await page.getByLabel('普托 小计').fill('90');
  await page.getByLabel('普托 小计').press('Tab');
  await expect(puRow).toContainText('小计手改');
  await expect(page.getByLabel('普托 小计')).toHaveValue('90.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥110.00');
  await expect(page.getByTestId('summary-total')).toHaveText('¥115.00');

  // manual total: 130, changing discount does not change it; restore auto
  await page.locator('#order-total').fill('130');
  await page.locator('#order-total').press('Tab');
  await expect(page.getByTestId('summary-total')).toHaveText('¥130.00');
  await expect(page.locator('.totals-inputs .badge', { hasText: '已手改' })).toBeVisible();
  await expect(page.locator('.summary-flag')).toBeVisible();
  await page.locator('#order-discount').fill('0');
  await page.locator('#order-discount').press('Tab');
  await expect(page.getByTestId('summary-total')).toHaveText('¥130.00');
  await page.getByRole('button', { name: '恢复自动计算' }).click();
  await expect(page.getByTestId('summary-total')).toHaveText('¥120.00');
  await expect(page.locator('.summary-flag')).toHaveCount(0);
  await page.locator('#order-discount').fill('5');
  await page.locator('#order-discount').press('Tab');
  await expect(page.getByTestId('summary-total')).toHaveText('¥115.00');

  // save as pending
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.page-title')).toHaveText('测试客户');
  await expect(page.locator('.page-head')).toContainText('待完成');
  await expect(page.locator('.page-desc')).toContainText('终末地');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥115.00');
  const table = page.locator('.detail-table');
  await expect(table).toContainText('普托');
  await expect(table).toContainText('托管');
  await expect(table).toContainText('小计手改');
  await expect(table).toContainText('¥50.00');
  await expect(table).toContainText('¥90.00');
  await expect(table).toContainText('范围测试项');
  await expect(table).toContainText('¥20.00');
  await expect(table).toContainText('基建毕业蓝图');
  await expect(table.locator('tbody tr')).toHaveCount(3);
  await expect(page.locator('.detail-note')).toHaveText('请晚上交付');

  // total row: 90 + 20 + 0 + 10 - 5 = 115
  await expect(page.locator('.detail-side')).toContainText('明细合计');
  await expect(page.locator('.detail-side')).toContainText('加急费');
  await expect(page.locator('.detail-side')).toContainText('折扣');

  // persistence after reload
  await page.reload();
  await expect(page.locator('.page-title')).toHaveText('测试客户');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥115.00');
  await expect(page.locator('.detail-table tbody tr')).toHaveCount(3);

  // copy summary
  await page.getByRole('button', { name: '复制摘要' }).click();
  await expect(page.locator('.toast').filter({ hasText: '订单摘要已复制到剪贴板' })).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('【代肝订单】客户：测试客户');
  expect(clip).toContain('托管/普托 ×2月  ¥50.00 = ¥90.00');
  expect(clip).toContain('任务/范围测试项 ×1个  ¥20.00 = ¥20.00');
  expect(clip).toContain('最终总价：¥115.00');
  expect(clip).toContain('备注：请晚上交付');

  // change price list -> historical order remains unchanged
  await navTo(page, '价目表管理');
  const priceRow = page.locator('.price-item-row', { hasText: '普托' });
  await priceRow.getByRole('button', { name: '编辑项目' }).click();
  const priceModal = page.locator('.modal-card');
  await priceModal.locator('#item-name').fill('普托（新）');
  await priceModal.locator('#item-price').fill('99');
  await priceModal.getByRole('button', { name: '保存' }).click();
  await expect(priceModal).toBeHidden();
  await expect(page.locator('.price-item-row', { hasText: '普托（新）' })).toContainText('¥99.00');

  await navTo(page, '代肝订单');
  await page.locator('.order-row', { hasText: '测试客户' }).locator('.order-row-main').click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  const tableAfter = page.locator('.detail-table');
  await expect(tableAfter).toContainText('普托');
  await expect(tableAfter).not.toContainText('普托（新）');
  await expect(tableAfter).toContainText('¥50.00');
  await expect(tableAfter).toContainText('¥90.00');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥115.00');

  // complete (with confirm), disappears from home, appears in completed list, reopen (with confirm)
  await page.locator('.page-head').getByRole('button', { name: '标记完成' }).click();
  await expect(page.locator('.confirm-card')).toContainText('测试客户');
  await confirmDialogAction(page, '标记完成');
  await expect(page.locator('.page-head')).toContainText('已完成');
  await expect(page.locator('.page-desc')).toContainText('完成 ');
  await navTo(page, '首页');
  await expect(page.locator('.home-task-row', { hasText: '测试客户' })).toHaveCount(0);

  await navTo(page, '代肝订单');
  const orderRow = page.locator('.order-row', { hasText: '测试客户' });
  await expect(orderRow).toContainText('已完成');
  await orderRow.getByRole('button', { name: '改回待完成' }).click();
  await expect(page.locator('.confirm-card')).toContainText('清空完成时间');
  await confirmDialogAction(page, '改回待完成');
  await expect(orderRow).toContainText('待完成');
  await expect(orderRow).not.toContainText('已完成');

  // filters
  const search = page.getByLabel('按客户名称搜索');
  await search.fill('不存在');
  await expect(page.locator('.content')).toContainText('筛选无结果');
  await page.locator('.content').getByRole('button', { name: '清空筛选' }).last().click();
  await expect(orderRow).toBeVisible();
  await page.getByLabel('按状态筛选').selectOption('done');
  await expect(page.locator('.content')).toContainText('筛选无结果');
  await page.getByLabel('按状态筛选').selectOption('pending');
  await expect(orderRow).toBeVisible();
  await page.getByLabel('按游戏分类筛选').selectOption({ label: '终末地' });
  await expect(orderRow).toBeVisible();
  await page.getByLabel('按状态筛选').selectOption('all');
  await page.getByLabel('按游戏分类筛选').selectOption('all');
  await search.fill('测试');
  await expect(orderRow).toBeVisible();
  await search.fill('');

  // delete order
  await orderRow.getByRole('button', { name: '删除订单 测试客户' }).click();
  await expect(page.locator('.confirm-card')).toContainText('无法恢复');
  await confirmDialogAction(page, '确认删除');
  await expect(page.locator('.content')).toContainText('还没有代肝订单');
});

test('orders: form validation, range item unfilled warning, edit preserves status and snapshot on add', async ({ page }) => {
  await ensureRangeItem(page);
  await page.goto('/#/orders/new');
  await expect(page.locator('#order-game')).not.toHaveValue('');

  // validation: missing customer
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.form-error')).toContainText('请填写客户名称');
  await expect(page.locator('.toast').filter({ hasText: '请填写客户名称' })).toBeVisible();

  // validation: missing items
  await page.locator('#order-customer').fill('校验客户');
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.form-error')).toContainText('请至少选择一个代肝项目');

  // add only range item (main quest), leave actual price empty -> saves with 0 and warning retained
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await picker.locator('.picker-item', { hasText: '范围测试项' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator('.order-item-row')).toHaveCount(1);
  await expect(page.locator('.order-item-row')).toContainText('未填实际价，按 ¥0.00 计');
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.page-title')).toHaveText('校验客户');
  await expect(page.locator('.detail-table')).toContainText('未填实际价');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥0.00');

  // edit order: add fixed item after price change of 普托
  await navTo(page, '价目表管理');
  const priceRow = page.locator('.price-item-row', { hasText: '普托' });
  await priceRow.getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('50');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  await navTo(page, '代肝订单');
  await page.locator('.order-row', { hasText: '校验客户' }).getByRole('button', { name: '编辑' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('编辑订单');
  await expect(page.locator('.order-item-row')).toContainText('范围测试项');
  await expect(page.locator('.order-item-row')).not.toContainText('普托');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker2 = page.locator('.modal-card');
  await picker2.locator('.picker-item', { hasText: '普托' }).locator('input[type=checkbox]').check();
  await picker2.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker2).toBeHidden();
  await expect(page.locator('.order-item-row')).toHaveCount(2);
  await expect(page.locator('.order-item-row', { hasText: '普托' })).toContainText('参考价 ¥50.00');
  await page.locator('.order-form').getByRole('button', { name: '保存修改' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-table')).toContainText('普托');
  await expect(page.locator('.detail-table')).toContainText('¥50.00');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥50.00');
  await expect(page.locator('.page-head')).toContainText('待完成');
});

test('orders: game category navigation filters orders like the price list, and keeps deleted-category orders under 未分类', async ({ page }) => {
  // prepare a second game category with one free item
  await page.goto('/#/price');
  await page.getByRole('button', { name: '新建游戏分类' }).first().click();
  let modal = page.locator('.modal-card');
  await modal.locator('#game-name').fill('第二游戏');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await page.locator('.game-item', { hasText: '第二游戏' }).locator('.game-item-select').click();
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('默认分组');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await page.locator('.group-card', { hasText: '默认分组' }).getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('第二游戏免费项');
  await modal.getByRole('button', { name: '免费', exact: true }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('.price-item-row', { hasText: '第二游戏免费项' })).toContainText('免费');

  // create an order in 第二游戏
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-game').selectOption({ label: '第二游戏' });
  await page.locator('#order-customer').fill('分类客户B');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await picker.locator('.picker-item', { hasText: '第二游戏免费项' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.page-title')).toHaveText('分类客户B');

  // create an order in 终末地 (default first enabled game)
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('分类客户A');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker2 = page.locator('.modal-card');
  await picker2.locator('.picker-item', { hasText: '基建毕业蓝图' }).locator('input[type=checkbox]').check();
  await picker2.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker2).toBeHidden();
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');

  // game category navigation on the orders page
  await navTo(page, '代肝订单');
  const nav = page.getByTestId('order-game-nav');
  await expect(nav).toBeVisible();
  const allBtn = nav.locator('.order-game-select', { hasText: '全部订单' });
  const game2Btn = nav.locator('.order-game-select', { hasText: '第二游戏' });
  const endfieldBtn = nav.locator('.order-game-select', { hasText: '终末地' });
  await expect(allBtn).toContainText('2 单');
  await expect(game2Btn).toContainText('1 单');
  await expect(endfieldBtn).toContainText('1 单');
  await expect(allBtn).toHaveClass(/active/);
  await expect(page.locator('.order-row')).toHaveCount(2);

  await game2Btn.click();
  await expect(game2Btn).toHaveClass(/active/);
  await expect(allBtn).not.toHaveClass(/active/);
  await expect(page.locator('.order-row')).toHaveCount(1);
  await expect(page.locator('.order-row')).toContainText('分类客户B');
  await expect(page.locator('.order-row')).not.toContainText('分类客户A');
  await expect(page).toHaveURL(/game=/);
  await expect(page.getByLabel('按游戏分类筛选')).not.toHaveValue('all');
  await expect(page.locator('.list-summary')).toContainText('当前分类：第二游戏');

  await endfieldBtn.click();
  await expect(page.locator('.order-row')).toHaveCount(1);
  await expect(page.locator('.order-row')).toContainText('分类客户A');
  await expect(page.locator('.order-row')).not.toContainText('分类客户B');

  await allBtn.click();
  await expect(page.locator('.order-row')).toHaveCount(2);
  await expect(page.getByLabel('按游戏分类筛选')).toHaveValue('all');

  // delete the second game category: its historical order stays as 未分类 with snapshot
  await navTo(page, '价目表管理');
  await page.locator('.game-item', { hasText: '第二游戏' }).getByRole('button', { name: '删除游戏分类' }).click();
  await confirmDialogAction(page, '确认删除');
  await expect(page.locator('.game-item', { hasText: '第二游戏' })).toHaveCount(0);

  await navTo(page, '代肝订单');
  const navAfter = page.getByTestId('order-game-nav');
  const uncategorized = navAfter.locator('.order-game-select', { hasText: '未分类订单' });
  await expect(uncategorized).toBeVisible();
  await expect(uncategorized).toContainText('1 单');
  await expect(navAfter.locator('.order-game-select', { hasText: '全部订单' })).toContainText('2 单');
  await uncategorized.click();
  await expect(page.locator('.order-row')).toHaveCount(1);
  await expect(page.locator('.order-row')).toContainText('分类客户B');
  await expect(page.locator('.order-row')).toContainText('第二游戏');
  await expect(page.locator('.order-row')).not.toContainText('分类客户A');
});
