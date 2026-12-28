import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: linked projects can be nested up to 3 levels and nested sub-items can be freely expanded and checked', async ({ page }) => {
  await page.goto('/#/price');

  // base leaf price
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('100');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  // third level: 项目C links 普托
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('第三层');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  let card = page.locator('.group-card', { hasText: '第三层' });
  await card.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('项目C');
  await modal.getByRole('switch', { name: '关联时允许选择子项目' }).click();
  await modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '托管 · 普托' }).locator('.item-link-option-main input[type=checkbox]').check();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(card.locator('.price-item-row', { hasText: '项目C' }).locator('.price-item-price')).toContainText('¥100.00');

  // second level: 项目B links 项目C (links a project that itself links another project)
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('第二层');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  card = page.locator('.group-card', { hasText: '第二层' });
  await card.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('项目B');
  await modal.getByRole('switch', { name: '关联时允许选择子项目' }).click();
  await modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '第三层 · 项目C' }).locator('.item-link-option-main input[type=checkbox]').check();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(card.locator('.price-item-row', { hasText: '项目B' }).locator('.price-item-price')).toContainText('¥100.00');

  // first level: 项目A links 项目B; its edit modal can expand the nested content and toggle 普托
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('第一层');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  card = page.locator('.group-card', { hasText: '第一层' });
  await card.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('项目A');
  const optionB = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '第二层 · 项目B' });
  await optionB.locator('.item-link-option-main input[type=checkbox]').check();
  const nestedSubgroup = optionB.locator('.item-link-subgroup').first();
  await expect(nestedSubgroup).toContainText('项目C');
  const nestedLeaf = optionB.getByLabel('关联子项目 普托');
  await expect(nestedLeaf).toBeChecked();
  await nestedLeaf.uncheck();
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥0.00');
  await nestedLeaf.check();
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥100.00');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const rowA = card.locator('.price-item-row', { hasText: '项目A' });
  await expect(rowA.locator('.price-item-price')).toContainText('¥100.00');

  // price page sub-items panel: expand A -> B -> C and freely toggle the nested leaf
  await rowA.getByRole('button', { name: '展开子项 项目A' }).click();
  const targetB = card.locator('.price-linked-target-row', { hasText: '项目B' });
  await expect(targetB).toBeVisible();
  await targetB.getByRole('button', { name: '展开子项 项目B' }).click();
  const subgroupC = card.locator('.linked-subgroup-row', { hasText: '项目C' });
  await expect(subgroupC).toBeVisible();
  await subgroupC.getByRole('button', { name: '展开子项 项目C' }).click();
  const leafPutuo = card.locator('.linked-leaf-row', { hasText: '普托' });
  await expect(leafPutuo).toBeVisible();
  const leafCheck = card.getByLabel('包含子项目 普托');
  await expect(leafCheck).toBeChecked();
  await leafCheck.uncheck();
  await expect(rowA.locator('.price-item-price')).toContainText('¥0.00');
  await leafCheck.check();
  await expect(rowA.locator('.price-item-price')).toContainText('¥100.00');

  // order picker also expands A -> B -> C -> 普托 and lets the leaf be selected
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('嵌套关联客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const parentA = picker.locator('.picker-item-parent', { hasText: '项目A' });
  await parentA.getByRole('button', { name: '展开子项 项目A' }).click();
  const linkedContent = picker.locator('.picker-linked-content');
  const pickTargetB = linkedContent.locator('.picker-linked-target', { hasText: '项目B' });
  await pickTargetB.getByRole('button', { name: '展开子项 项目B' }).click();
  const pickSubgroupC = linkedContent.locator('.picker-linked-target.is-subgroup', { hasText: '项目C' });
  await pickSubgroupC.getByRole('button', { name: '展开子项 项目C' }).click();
  const pickLeafPutuo = linkedContent.locator('.picker-linked-leaf', { hasText: '托管 · 普托' });
  await expect(pickLeafPutuo).toBeVisible();
  await pickLeafPutuo.locator('input[type=checkbox]').check();
  await expect(page.getByTestId('picker-foot-info')).toContainText('已选 1 项 · 合计 ¥100.00');
});
