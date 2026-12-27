import { test, expect } from '@playwright/test';

test('price list: linked group-level projects only show their edited description/notes to the right of the title, without automatic association or bundle badges', async ({ page }) => {
  await page.goto('/#/price');

  // give 普托 a real price so the linked subtotal is visible
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('100');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });

  // create a linked project and enable its own link capability switches too
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('四号谷地拓荒');
  await modal.getByRole('switch', { name: '关联时允许设置数量' }).click();
  await modal.getByRole('switch', { name: '关联时允许选择子项目' }).click();
  const option = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '托管 · 普托' });
  await option.locator('.item-link-option-main input[type=checkbox]').check();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  const packRow = packCard.locator('.price-item-row', { hasText: '四号谷地拓荒' });

  // edit the hint content via the 编辑提示 modal
  await packRow.getByRole('button', { name: '编辑提示 四号谷地拓荒' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('我编辑的包含内容说明');
  await modal.locator('#hint-secondary').fill('我编辑的备注提示');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();

  await expect(packRow.locator('.price-item-desc')).toContainText('我编辑的包含内容说明 · 我编辑的备注提示');
  await expect(packRow).not.toContainText('组合项 · 子项合计');
  await expect(packRow).not.toContainText('关联项目');
  await expect(packRow).not.toContainText('关联：');
  await expect(packRow).not.toContainText('关联可设数量');
  await expect(packRow).not.toContainText('关联可选子项');
  await expect(packRow).not.toContainText('关联 1 个项目');

  // even when it has its own sub-item, the linked project hides bundle badges and still shows the edited hint only
  await packRow.getByRole('button', { name: '添加子项' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('矿点');
  await modal.locator('#item-price').fill('20');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(packRow.locator('.price-item-price')).toContainText('¥120.00');
  await expect(packRow.locator('.price-item-desc')).toContainText('我编辑的包含内容说明 · 我编辑的备注提示');
  await expect(packRow).not.toContainText('组合项 · 子项合计');
  await expect(packRow).not.toContainText('关联：');
  await expect(packRow.locator('.child-count')).toHaveCount(0);

  // non-linked projects still show their normal type badge
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('普通项目');
  await modal.locator('#item-price').fill('50');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(packCard.locator('.price-item-row', { hasText: '普通项目' })).toContainText('固定价');
});
