import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: sub-items of a linked project show their own map hint in the link picker and the order picker', async ({ page }) => {
  await page.goto('/#/price');

  // add a specific task under 任务 · 主线任务 with map 四号谷地, and allow choosing sub-items when linked
  const taskCard = page.locator('.group-card', { hasText: '任务' });
  const mainRow = taskCard.locator('.price-item-row', { hasText: '主线任务' });
  await mainRow.getByRole('button', { name: '添加具体任务' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-map').selectOption({ label: '四号谷地' });
  await modal.locator('#item-name').fill('主线子任务');
  await modal.locator('#item-price').fill('10');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow.locator('.price-item-price')).toContainText('¥10.00');

  await mainRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.getByRole('switch', { name: '关联时允许选择子项目' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow).toContainText('关联可选子项');

  // create 开荒套餐 group and a top-level linked project referencing 主线任务
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('四号谷地拓荒');
  const mainOption = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '任务 · 主线任务' });
  await mainOption.locator('.item-link-option-main input[type=checkbox]').check();
  const childPicker = mainOption.locator('.item-link-children');
  await expect(childPicker).toBeVisible();
  const taskOption = childPicker.locator('.item-link-child-option', { hasText: '主线子任务' });
  await expect(taskOption).toContainText('地图：四号谷地');
  await expect(taskOption.locator('.picker-item-price, .item-link-option-price')).toContainText('¥10.00');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥10.00');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packRow = packCard.locator('.price-item-row', { hasText: '四号谷地拓荒' });
  await expect(packRow.locator('.price-item-price')).toContainText('¥10.00');

  // order picker: expanded linked target tasks show the same map hint
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('地图提示客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const packPicker = picker.locator('.picker-item-parent', { hasText: '四号谷地拓荒' });
  await packPicker.getByRole('button', { name: '展开子项 四号谷地拓荒' }).click();
  const linkedContent = picker.locator('.picker-linked-content');
  const target = linkedContent.locator('.picker-linked-target', { hasText: '主线任务' });
  await expect(target.locator('.picker-item-price')).toContainText('全部 ¥10.00');
  await target.getByRole('button', { name: '展开子项 主线任务' }).click();
  const leaf = linkedContent.locator('.picker-linked-leaf.is-nested', { hasText: '主线子任务' });
  await expect(leaf).toBeVisible();
  await expect(leaf).toContainText('地图：四号谷地');
  await expect(leaf.locator('.picker-item-price')).toContainText('¥10.00');
  await picker.getByRole('button', { name: '取消' }).click();
  await expect(picker).toBeHidden();
});
