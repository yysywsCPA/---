import { test, expect } from '@playwright/test';

test('price list: a project can link other projects from its own group, including projects that already have links', async ({ page }) => {
  await page.goto('/#/price');

  await page.getByRole('button', { name: '新建分组' }).first().click();
  let modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('同组测试');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const card = page.locator('.group-card', { hasText: '同组测试' });

  // create 同组项目A (¥100) and 同组项目B (¥50) in the same group
  for (const [name, price] of [
    ['同组项目A', '100'],
    ['同组项目B', '50'],
  ] as const) {
    await card.getByRole('button', { name: '添加项目' }).click();
    modal = page.locator('.modal-card');
    await modal.locator('#item-name').fill(name);
    await modal.locator('#item-price').fill(price);
    await modal.getByRole('button', { name: '保存' }).click();
    await expect(modal).toBeHidden();
  }
  const rowA = card.locator('.price-item-row', { hasText: '同组项目A' });

  // edit 同组项目A: 同组项目B is offered in the link list
  await rowA.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  const optionB = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '同组测试 · 同组项目B' });
  await expect(optionB).toBeVisible();
  await optionB.locator('.item-link-option-main input[type=checkbox]').check();
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥50.00');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(rowA.locator('.price-item-price')).toContainText('¥50.00');

  // create 同组项目C in the same group and link it to 同组项目A (which already has links)
  await card.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('同组项目C');
  const optionA = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '同组测试 · 同组项目A' });
  await expect(optionA).toBeVisible();
  await optionA.locator('.item-link-option-main input[type=checkbox]').check();
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥50.00');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const rowC = card.locator('.price-item-row', { hasText: '同组项目C' });
  await expect(rowC.locator('.price-item-price')).toContainText('¥50.00');
});
