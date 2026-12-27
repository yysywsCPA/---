import { test, expect } from '@playwright/test';

test('price list: free projects such as 基建毕业蓝图 can be linked as target projects', async ({ page }) => {
  await page.goto('/#/price');

  // 基建毕业蓝图 is a free item in the seed price list
  const infraCard = page.locator('.group-card', { hasText: '基建' });
  const blueprintRow = infraCard.locator('.price-item-row', { hasText: '基建毕业蓝图' });
  await expect(blueprintRow).toContainText('免费');

  // create a group-level project and link the free project
  await page.getByRole('button', { name: '新建分组' }).first().click();
  let modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('免费项目关联套餐');
  const freeOption = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '基建 · 基建毕业蓝图' });
  await expect(freeOption).toBeVisible();
  await expect(freeOption).toContainText('免费');
  await freeOption.locator('.item-link-option-main input[type=checkbox]').check();
  await expect(modal.getByTestId('item-link-hint')).toContainText('基建 / 基建毕业蓝图');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥0.00');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  const packRow = packCard.locator('.price-item-row', { hasText: '免费项目关联套餐' });
  await expect(packRow).toContainText('关联：基建毕业蓝图');
  await expect(packRow.locator('.price-item-price')).toContainText('¥0.00');

  // editing keeps the free project checked
  await packRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  const checkedOption = modal.getByTestId('item-link-options').locator('.item-link-option.checked');
  await expect(checkedOption).toContainText('基建 · 基建毕业蓝图');
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();
});
