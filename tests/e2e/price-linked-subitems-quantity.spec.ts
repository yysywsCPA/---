import { test, expect } from '@playwright/test';

test('price list: the linked target row in the project sub-items panel reflects and edits the linked quantity setting', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { hasText: '托管' });

  // 普托: price 100 and enable linked quantity
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('100');
  await modal.getByRole('switch', { name: '关联时允许设置数量' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  // create 开荒套餐 group and link 普托 with quantity 2
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('开荒套餐内容');
  const option = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '托管 · 普托' });
  await option.locator('.item-link-option-main input[type=checkbox]').check();
  await modal.getByLabel('关联 普托 数量').fill('2');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  const packRow = packCard.locator('.price-item-row', { hasText: '开荒套餐内容' });
  await expect(packRow.locator('.price-item-price')).toContainText('¥200.00');

  // expand the project: linked target row has its own quantity input matching the link setting
  await packRow.getByRole('button', { name: '展开子项 开荒套餐内容' }).click();
  const linkedTargetRow = packCard.locator('.price-linked-target-row', { hasText: '普托' });
  await expect(linkedTargetRow).toBeVisible();
  const qtyInput = linkedTargetRow.getByLabel('关联 普托 数量');
  await expect(qtyInput).toBeVisible();
  await expect(qtyInput).toHaveValue('2');
  await expect(linkedTargetRow).toContainText('数量 ×2');
  await expect(linkedTargetRow.locator('.price-item-price')).toContainText('¥200.00');

  // editing the quantity in the sub-items row recalculates the linked target and project price
  await qtyInput.fill('3');
  await expect(linkedTargetRow.locator('.price-item-price')).toContainText('¥300.00');
  await expect(linkedTargetRow).toContainText('数量 ×3');
  await expect(packRow.locator('.price-item-price')).toContainText('¥300.00');
  await expect(linkedTargetRow.getByLabel('关联 普托 数量')).toHaveValue('3');

  await linkedTargetRow.getByLabel('关联 普托 数量').fill('1');
  await expect(linkedTargetRow.locator('.price-item-price')).toContainText('¥100.00');
  await expect(packRow.locator('.price-item-price')).toContainText('¥100.00');
  await expect(linkedTargetRow).not.toContainText('数量 ×');

  await linkedTargetRow.getByLabel('关联 普托 数量').fill('4');
  await expect(packRow.locator('.price-item-price')).toContainText('¥400.00');

  // closing the target's quantity switch is reflected in the sub-items row too
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByRole('switch', { name: '关联时允许设置数量' })).toHaveAttribute('aria-checked', 'true');
  await modal.getByRole('switch', { name: '关联时允许设置数量' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(linkedTargetRow.getByLabel('关联 普托 数量')).toHaveCount(0);
  await expect(linkedTargetRow.locator('.price-item-price')).toContainText('¥100.00');
  await expect(packRow.locator('.price-item-price')).toContainText('¥100.00');
});
