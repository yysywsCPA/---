import { test, expect } from '@playwright/test';
import { confirmDialogAction, navTo } from './helpers';

test('tasks: 主线 / 支线 / 角色任务 expand to specific task lists whose prices sum into the task type total', async ({ page }) => {
  await page.goto('/#/price');
  const taskGroup = page.locator('.group-card', { hasText: '任务' });
  const mainRow = taskGroup.locator('.price-item-row', { hasText: '主线任务' });
  const sideRow = taskGroup.locator('.price-item-row', { hasText: '支线任务' });
  const roleRow = taskGroup.locator('.price-item-row', { hasText: '角色任务' });

  for (const row of [mainRow, sideRow, roleRow]) {
    await expect(row).toContainText('组合项 · 子项合计');
    await expect(row).toContainText('暂无子项');
    await expect(row.locator('.price-item-price')).toContainText('¥0.00');
  }
  await expect(mainRow).toContainText('/ 进程');
  await expect(sideRow).toContainText('/ 个');
  await expect(roleRow).toContainText('/ 个');
  await expect(mainRow).toHaveCount(1);

  // add two specific main tasks: units inherit 进程, prices sum to 25
  await mainRow.getByRole('button', { name: '添加具体任务' }).click();
  let modal = page.locator('.modal-card');
  await expect(modal.locator('.static-field')).toContainText('主线任务');
  await expect(modal.locator('#item-unit')).toHaveValue('进程');
  await modal.locator('#item-name').fill('主线A');
  await modal.locator('#item-price').fill('10');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow.locator('.price-item-price')).toContainText('¥10.00');

  await mainRow.getByRole('button', { name: '添加具体任务' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('主线B');
  await modal.locator('#item-price').fill('15');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow.locator('.price-item-price')).toContainText('¥25.00');

  await mainRow.getByRole('button', { name: '添加具体任务' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('主线C');
  await modal.locator('#item-price').fill('5');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow.locator('.price-item-price')).toContainText('¥30.00');

  // expand main task list and verify children and prices
  await mainRow.getByRole('button', { name: '展开子项 主线任务' }).click();
  const mainChildren = page.getByTestId(/^price-children-/).filter({ hasText: '主线A' });
  await expect(mainChildren).toBeVisible();
  await expect(mainChildren.locator('.child-row')).toHaveCount(3);
  await expect(mainChildren.locator('.child-row', { hasText: '主线A' }).locator('.price-item-price')).toContainText('¥10.00');
  await expect(mainChildren.locator('.child-row', { hasText: '主线B' }).locator('.price-item-price')).toContainText('¥15.00');
  await expect(mainChildren.locator('.child-row', { hasText: '主线C' }).locator('.price-item-price')).toContainText('¥5.00');

  // disable / edit / delete specific task recalculates the task type total
  await mainChildren.locator('.child-row', { hasText: '主线B' }).getByRole('switch', { name: '启用项目 主线B' }).click();
  await expect(mainRow.locator('.price-item-price')).toContainText('¥15.00');
  await mainChildren.locator('.child-row', { hasText: '主线B' }).getByRole('switch', { name: '启用项目 主线B' }).click();
  await expect(mainRow.locator('.price-item-price')).toContainText('¥30.00');

  await mainChildren.locator('.child-row', { hasText: '主线A' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('.static-field')).toContainText('主线任务');
  await modal.locator('#item-price').fill('20');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow.locator('.price-item-price')).toContainText('¥40.00');

  await mainChildren.locator('.child-row', { hasText: '主线C' }).getByRole('button', { name: '删除项目' }).click();
  await expect(page.locator('.confirm-card')).toContainText('历史订单已保留价格快照');
  await confirmDialogAction(page, '确认删除');
  await expect(mainRow.locator('.price-item-price')).toContainText('¥35.00');
  await expect(mainChildren.locator('.child-row')).toHaveCount(2);

  // side tasks: 5 + 8 = 13
  await sideRow.getByRole('button', { name: '添加具体任务' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#item-unit')).toHaveValue('个');
  await modal.locator('#item-name').fill('支线A');
  await modal.locator('#item-price').fill('5');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await sideRow.getByRole('button', { name: '添加具体任务' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('支线B');
  await modal.locator('#item-price').fill('8');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(sideRow.locator('.price-item-price')).toContainText('¥13.00');

  // role task: 6
  await roleRow.getByRole('button', { name: '添加具体任务' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('角色A');
  await modal.locator('#item-price').fill('6');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(roleRow.locator('.price-item-price')).toContainText('¥6.00');

  // order picker: task bundles can expand to specific tasks; selecting the bundle checkbox selects all specific tasks with live total
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('任务客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const mainPicker = picker.locator('.picker-item-parent', { hasText: '主线任务' });
  await expect(mainPicker).toContainText('组合项 · 子项合计');
  await expect(mainPicker.locator('.picker-item-price')).toContainText('¥35.00');
  await expect(picker.locator('.picker-child')).toHaveCount(0);
  await mainPicker.getByRole('button', { name: '展开子项 主线任务' }).click();
  await expect(picker.locator('.picker-child', { hasText: '主线A' }).locator('.picker-item-price')).toContainText('¥20.00');
  await expect(picker.locator('.picker-child', { hasText: '主线B' }).locator('.picker-item-price')).toContainText('¥15.00');
  await expect(picker.locator('.picker-item-parent', { hasText: '支线任务' }).locator('.picker-item-price')).toContainText('¥13.00');
  await expect(picker.locator('.picker-item-parent', { hasText: '角色任务' }).locator('.picker-item-price')).toContainText('¥6.00');
  await mainPicker.locator('input[type=checkbox]').check();
  await expect(page.getByTestId('picker-foot-info')).toContainText('已选 2 项 · 合计 ¥35.00');
  await expect(mainPicker.locator('.picker-item-price')).toContainText('已选 ¥35.00');
  await expect(mainPicker).toContainText('已选 2/2 项');
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator('.order-item-row')).toHaveCount(2);
  await expect(page.locator('.order-item-row', { hasText: '主线A' })).toContainText('参考价 ¥20.00');
  await expect(page.locator('.order-item-row', { hasText: '主线B' })).toContainText('参考价 ¥15.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥35.00');
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥35.00');
  await expect(page.locator('.detail-table')).toContainText('主线A');
  await expect(page.locator('.detail-table')).toContainText('主线B');
  await expect(page.locator('.detail-table')).toContainText('¥20.00');
  await expect(page.locator('.detail-table')).toContainText('¥15.00');
});
