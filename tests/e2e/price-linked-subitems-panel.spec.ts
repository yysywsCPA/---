import { test, expect } from '@playwright/test';

test('price list: linked target appears in the project sub-items panel with selectable children, and its editing allows further links except the referrer', async ({ page }) => {
  await page.goto('/#/price');

  // create two specific tasks under 任务 · 主线任务 (with maps) and allow choosing sub-items when linked
  const taskCard = page.locator('.group-card', { has: page.locator('.group-title', { hasText: '任务' }) });
  const mainRow = taskCard.locator('.price-item-row', { hasText: '主线任务' });
  for (const [name, price, map] of [
    ['拓荒任务A', '10', '四号谷地'],
    ['拓荒任务B', '20', '武陵'],
  ] as const) {
    await mainRow.getByRole('button', { name: '添加具体任务' }).click();
    const addModal = page.locator('.modal-card');
    await addModal.locator('#item-map').selectOption({ label: map });
    await addModal.locator('#item-name').fill(name);
    await addModal.locator('#item-price').fill(price);
    await addModal.getByRole('button', { name: '保存' }).click();
    await expect(addModal).toBeHidden();
  }
  await expect(mainRow.locator('.price-item-price')).toContainText('¥30.00');

  await mainRow.getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.getByRole('switch', { name: '关联时允许选择子项目' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow).toContainText('关联可选子项');

  // create 开荒套餐 group and link 四号谷地拓荒 to 任务 · 主线任务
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
  await expect(mainOption.locator('.item-link-children')).toContainText('已选 2/2');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥30.00');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  const packRow = packCard.locator('.price-item-row', { hasText: '四号谷地拓荒' });
  await expect(packRow).not.toContainText('关联：');
  await expect(packRow).not.toContainText('关联项目');
  await expect(packRow.locator('.price-item-price')).toContainText('¥30.00');

  // expand 四号谷地拓荒: its sub-items panel now includes the linked 主线任务 and its children
  await packRow.getByRole('button', { name: '展开子项 四号谷地拓荒' }).click();
  const linkedTargetRow = packCard.locator('.price-linked-target-row', { hasText: '主线任务' });
  await expect(linkedTargetRow).toBeVisible();
  await expect(linkedTargetRow).toContainText('关联项目 · 任务');
  await expect(linkedTargetRow).toContainText('已选 2/2 子项');
  await expect(linkedTargetRow.locator('.price-item-price')).toContainText('¥30.00');
  await linkedTargetRow.getByRole('button', { name: '展开子项 主线任务' }).click();
  const linkedChildren = packCard.locator('.price-linked-target-children');
  await expect(linkedChildren.locator('.linked-leaf-row')).toHaveCount(2);
  const taskA = linkedChildren.locator('.linked-leaf-row', { hasText: '拓荒任务A' });
  const taskB = linkedChildren.locator('.linked-leaf-row', { hasText: '拓荒任务B' });
  await expect(taskA).toContainText('地图：四号谷地');
  await expect(taskB).toContainText('地图：武陵');
  await expect(page.getByLabel('包含子项目 拓荒任务A')).toBeChecked();
  await expect(page.getByLabel('包含子项目 拓荒任务B')).toBeChecked();

  // unchecking a child removes it from the linked price and updates all totals
  await page.getByLabel('包含子项目 拓荒任务B').uncheck();
  await expect(linkedTargetRow).toContainText('已选 1/2 子项');
  await expect(linkedTargetRow.locator('.price-item-price')).toContainText('¥10.00');
  await expect(packRow.locator('.price-item-price')).toContainText('¥10.00');
  await expect(packRow).not.toContainText('关联：');
  await expect(taskB).toHaveClass(/is-excluded/);

  // re-checking restores the full price
  await page.getByLabel('包含子项目 拓荒任务B').check();
  await expect(linkedTargetRow.locator('.price-item-price')).toContainText('¥30.00');
  await expect(packRow.locator('.price-item-price')).toContainText('¥30.00');
  await expect(packRow).not.toContainText('关联：');

  // editing the linked target 主线任务: it can link other projects, but not the project that already links it
  await taskCard.locator('.price-item-row', { hasText: '主线任务' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByTestId('item-link-options')).toBeVisible();
  await expect(
    modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '开荒套餐 · 四号谷地拓荒' }),
  ).toHaveCount(0);
  await expect(
    modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '托管 · 普托' }),
  ).toBeVisible();
  await expect(modal.getByRole('switch', { name: '关联时允许选择子项目' })).toHaveAttribute('aria-checked', 'true');
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // the group-level linking project 四号谷地拓荒 still has association options
  await packRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByTestId('item-link-options')).toBeVisible();
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // editing 主线任务 from its own 任务 group behaves the same way: referrer excluded from link targets
  await taskCard.locator('.price-item-row', { hasText: '主线任务' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByTestId('item-link-options')).toBeVisible();
  await expect(
    modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '开荒套餐 · 四号谷地拓荒' }),
  ).toHaveCount(0);
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();
});
