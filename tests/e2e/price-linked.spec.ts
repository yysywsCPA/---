import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: a group-level project can link to multiple other projects, prices auto-sum and sync, and orders use the linked total', async ({ page }) => {
  await page.goto('/#/price');

  // give 托管 · 普托 a real price first
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('100');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(hostCard.locator('.price-item-row', { hasText: '普托' }).locator('.price-item-price')).toContainText('¥100.00');

  // create the 开荒套餐 group and a top-level linked project
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('开荒套餐A');
  await modal.locator('#item-unit').fill('套');
  const linkOptions = modal.getByTestId('item-link-options');
  await expect(linkOptions).toBeVisible();
  await linkOptions.locator('.item-link-option', { hasText: '托管 · 普托' }).locator('input[type=checkbox]').check();
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥100.00');
  await linkOptions.locator('.item-link-option', { hasText: '地图收集 · 四号谷地' }).locator('input[type=checkbox]').check();
  await expect(linkOptions.locator('.item-link-option.checked')).toHaveCount(2);
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥260.00');
  await expect(modal.locator('#item-price')).toHaveCount(0);
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  const packRow = packCard.locator('.price-item-row', { hasText: '开荒套餐A' });
  await expect(packRow).not.toContainText('关联：');
  await expect(packRow).not.toContainText('关联项目');
  await expect(packRow.locator('.price-item-price')).toContainText('¥260.00');

  // editing the linked top-level project preserves both checked targets
  await packRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByTestId('item-link-options').locator('.item-link-option.checked')).toHaveCount(2);
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥260.00');
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // changing a target price propagates to the linked top-level project
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('120');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(packRow.locator('.price-item-price')).toContainText('¥280.00');
  await expect(packRow).not.toContainText('关联：');

  // item picker: linked project contents are expandable and freely selectable with live pricing
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('关联套餐客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const foot = page.getByTestId('picker-foot-info');
  const packPicker = picker.locator('.picker-item-parent', { hasText: '开荒套餐A' });
  await expect(packPicker.locator('.picker-item-price')).toContainText('全部 ¥280.00');
  await expect(packPicker).toContainText('已选 0/7 项');
  await expect(packPicker).toContainText('关联：普托、四号谷地');

  // selecting the whole linked project toggles all freely selectable contents (普托 + 6 四号谷地子区域)
  await packPicker.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 7 项 · 合计 ¥280.00');
  await expect(packPicker.locator('.picker-item-price')).toContainText('已选 ¥280.00');
  await packPicker.locator('input[type=checkbox]').uncheck();
  await expect(foot).toContainText('已选 0 项 · 合计 ¥0.00');

  await packPicker.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  const linkedContent = picker.locator('.picker-linked-content');
  await expect(linkedContent).toBeVisible();
  const putuoLeaf = linkedContent.locator('.picker-linked-leaf', { hasText: '托管 · 普托' });
  await expect(putuoLeaf.locator('.picker-item-price')).toContainText('¥120.00');
  const sgTarget = linkedContent.locator('.picker-linked-target', { hasText: '四号谷地' });
  await expect(sgTarget.locator('.picker-item-price')).toContainText('全部 ¥160.00');
  await expect(sgTarget).toContainText('已选 0/6 项');
  await sgTarget.getByRole('button', { name: '展开子项 四号谷地' }).click();
  const nestedLeaves = linkedContent.locator('.picker-linked-leaf.is-nested');
  await expect(nestedLeaves).toHaveCount(6);
  await expect(nestedLeaves.filter({ hasText: '枢纽区' }).locator('.picker-item-price')).toContainText('¥40.00');
  await expect(nestedLeaves.filter({ hasText: '供能高地' }).locator('.picker-item-price')).toContainText('¥20.00');

  // freely pick individual contents under different linked projects and watch prices recalculate live
  await putuoLeaf.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 1 项 · 合计 ¥120.00');
  await expect(packPicker.locator('.picker-item-price')).toContainText('已选 ¥120.00');

  await nestedLeaves.filter({ hasText: '枢纽区' }).locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 2 项 · 合计 ¥160.00');
  await expect(sgTarget.locator('.picker-item-price')).toContainText('已选 ¥40.00');
  await expect(sgTarget.locator('.picker-item-price')).toContainText('全部 ¥160.00');
  await expect(sgTarget).toContainText('已选 1/6 项');

  await nestedLeaves.filter({ hasText: '供能高地' }).locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 3 项 · 合计 ¥180.00');
  await expect(sgTarget.locator('.picker-item-price')).toContainText('已选 ¥60.00');
  await expect(sgTarget).toContainText('已选 2/6 项');
  await expect(packPicker.locator('.picker-item-price')).toContainText('已选 ¥180.00');
  await expect(packPicker).toContainText('已选 3/7 项');

  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();

  // the selected linked contents become individual order items with their own source group / price
  await expect(page.locator('.order-item-row')).toHaveCount(3);
  await expect(page.locator('.order-item-row', { hasText: '普托' })).toContainText('参考价 ¥120.00');
  await expect(page.locator('.order-item-row', { hasText: '枢纽区' })).toContainText('参考价 ¥40.00');
  await expect(page.locator('.order-item-row', { hasText: '供能高地' })).toContainText('参考价 ¥20.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥180.00');
  await expect(page.getByTestId('summary-total')).toHaveText('¥180.00');

  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥180.00');
  await expect(page.locator('.detail-table tbody tr')).toHaveCount(3);
  await expect(page.locator('.detail-table')).toContainText('普托');
  await expect(page.locator('.detail-table')).toContainText('枢纽区');
  await expect(page.locator('.detail-table')).toContainText('供能高地');
});
