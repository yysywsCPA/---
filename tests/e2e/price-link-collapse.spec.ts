import { test, expect } from '@playwright/test';

test('price list edit modal: linked targets with sub-items can be collapsed and expanded while keeping their selection', async ({ page }) => {
  await page.goto('/#/price');

  const taskCard = page.locator('.group-card', { has: page.locator('.group-title', { hasText: '任务' }) });
  const mainRow = taskCard.locator('.price-item-row', { hasText: '主线任务' });
  await mainRow.getByRole('button', { name: '添加具体任务' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('折叠任务');
  await modal.locator('#item-price').fill('10');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await mainRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.getByRole('switch', { name: '关联时允许选择子项目' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('四号谷地拓荒');

  const option = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '任务 · 主线任务' });
  await option.locator('.item-link-option-main input[type=checkbox]').check();
  const childPicker = option.locator('.item-link-children');
  await expect(childPicker).toBeVisible();
  await expect(childPicker.locator('.item-link-child-option', { hasText: '折叠任务' }).locator('input[type=checkbox]')).toBeChecked();
  const collapseBtn = modal.getByRole('button', { name: '收起子项目 主线任务' });
  await expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
  await collapseBtn.click();

  // collapsed: child list hidden, target remains checked and selected count still reflected
  await expect(option.locator('.item-link-children')).toHaveCount(0);
  await expect(option.locator('.item-link-option-main input[type=checkbox]')).toBeChecked();
  await expect(modal.getByTestId('item-link-hint')).toContainText('主线任务（已选 1/1 子项）');
  const expandBtn = modal.getByRole('button', { name: '展开子项目 主线任务' });
  await expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
  await expandBtn.click();
  await expect(option.locator('.item-link-children')).toBeVisible();
  await expect(childPicker.locator('.item-link-child-option', { hasText: '折叠任务' }).locator('input[type=checkbox]')).toBeChecked();

  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(packCard.locator('.price-item-row', { hasText: '四号谷地拓荒' }).locator('.price-item-price')).toContainText('¥10.00');
});
