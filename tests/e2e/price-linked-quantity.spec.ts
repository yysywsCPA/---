import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: linked projects can set quantity when enabled on the target, and picker/order apply the quantity', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { hasText: '托管' });

  // 普托: price 100 and enable "allow quantity when linked"
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await expect(modal.getByRole('switch', { name: '关联时允许设置数量' })).toHaveAttribute('aria-checked', 'false');
  await modal.locator('#item-price').fill('100');
  await modal.getByRole('switch', { name: '关联时允许设置数量' }).click();
  await expect(modal.getByRole('switch', { name: '关联时允许设置数量' })).toHaveAttribute('aria-checked', 'true');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const putuoRow = hostCard.locator('.price-item-row', { hasText: '普托' });
  await expect(putuoRow).toContainText('关联可设数量');
  await expect(putuoRow.locator('.price-item-price')).toContainText('¥100.00');

  // 精托: price 180, keep the quantity switch off (independent per project)
  await hostCard.locator('.price-item-row', { hasText: '精托' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('180');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(hostCard.locator('.price-item-row', { hasText: '精托' })).not.toContainText('关联可设数量');

  // 四号谷地 bundle: enable the quantity switch as well
  const mapCard = page.locator('.group-card', { hasText: '地图收集' });
  const sgRow = mapCard.locator('.price-item-row', { hasText: '四号谷地' });
  await sgRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.getByRole('switch', { name: '关联时允许设置数量' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(sgRow).toContainText('关联可设数量');
  await expect(sgRow.locator('.price-item-price')).toContainText('¥160.00');

  // create 开荒套餐 group and bundle project
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('开荒套餐A');
  await modal.getByRole('switch', { name: '价格由子项目合计' }).click();
  await modal.locator('#item-unit').fill('套');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packRow = packCard.locator('.price-item-row', { hasText: '开荒套餐A' });

  // add linked sub-item: 普托 ×2, 四号谷地 ×2, 精托 (quantity locked to 1)
  await packRow.getByRole('button', { name: '添加子项' }).click();
  modal = page.locator('.modal-card');
  const linkOptions = modal.getByTestId('item-link-options');
  const hint = modal.getByTestId('item-link-hint');
  await linkOptions.locator('.item-link-option', { hasText: '托管 · 普托' }).locator('input[type=checkbox]').check();
  const putuoQty = modal.getByLabel('关联 普托 数量');
  await expect(putuoQty).toBeVisible();
  await expect(putuoQty).toHaveValue('1');
  await putuoQty.fill('2');
  await expect(hint).toContainText('普托 ×2');
  await expect(hint).toContainText('¥200.00');

  await linkOptions.locator('.item-link-option', { hasText: '地图收集 · 四号谷地' }).locator('input[type=checkbox]').check();
  const sgQty = modal.getByLabel('关联 四号谷地 数量');
  await expect(sgQty).toBeVisible();
  await sgQty.fill('2');
  await expect(hint).toContainText('四号谷地 ×2');
  await expect(hint).toContainText('¥520.00');

  await linkOptions.locator('.item-link-option', { hasText: '托管 · 精托' }).locator('input[type=checkbox]').check();
  await expect(modal.getByLabel('关联 精托 数量')).toHaveCount(0);
  await expect(hint).toContainText('精托');
  await expect(hint).toContainText('¥700.00');
  await expect(modal.locator('.item-link-qty')).toHaveCount(2);
  await modal.locator('#item-name').fill('开荒内容');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(packRow.locator('.price-item-price')).toContainText('¥700.00');

  await packRow.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  const childRow = packCard.locator('.price-children .child-row', { hasText: '开荒内容' });
  await expect(childRow.locator('.price-item-price')).toContainText('¥700.00');
  await expect(childRow).toContainText('关联：普托 ×2、四号谷地 ×2、精托');

  // editing preserves the configured quantities
  await childRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByLabel('关联 普托 数量')).toHaveValue('2');
  await expect(modal.getByLabel('关联 四号谷地 数量')).toHaveValue('2');
  await expect(modal.getByLabel('关联 精托 数量')).toHaveCount(0);
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // order picker applies linked quantities to selectable contents and live totals
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('数量套餐客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const foot = page.getByTestId('picker-foot-info');
  const packPicker = picker.locator('.picker-item-parent', { hasText: '开荒套餐A' });
  await expect(packPicker.locator('.picker-item-price')).toContainText('全部 ¥700.00');
  await expect(packPicker).toContainText('已选 0/8 项');
  await packPicker.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  const linkedRow = picker.locator('.picker-linked-parent', { hasText: '开荒内容' });
  await expect(linkedRow.locator('.picker-item-price')).toContainText('全部 ¥700.00');
  await expect(linkedRow).toContainText('关联：普托 ×2、四号谷地 ×2、精托');
  await linkedRow.getByRole('button', { name: '展开子项 开荒内容' }).click();
  const linkedContent = picker.locator('.picker-linked-content');

  const putuoLeaf = linkedContent.locator('.picker-linked-leaf', { hasText: '托管 · 普托' });
  await expect(putuoLeaf).toContainText('数量 ×2');
  await expect(putuoLeaf.locator('.picker-item-price')).toContainText('¥100.00 / 月 ×2');
  await putuoLeaf.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 1 项 · 合计 ¥200.00');
  await expect(linkedRow.locator('.picker-item-price')).toContainText('已选 ¥200.00');

  const jingtuoLeaf = linkedContent.locator('.picker-linked-leaf', { hasText: '托管 · 精托' });
  await expect(jingtuoLeaf).not.toContainText('数量 ×');
  await expect(jingtuoLeaf.locator('.picker-item-price')).toContainText('¥180.00');
  await jingtuoLeaf.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 2 项 · 合计 ¥380.00');

  const sgTarget = linkedContent.locator('.picker-linked-target', { hasText: '四号谷地' });
  await expect(sgTarget).toContainText('数量 ×2');
  await expect(sgTarget.locator('.picker-item-price')).toContainText('全部 ¥320.00');
  await sgTarget.getByRole('button', { name: '展开子项 四号谷地' }).click();
  const hubLeaf = linkedContent.locator('.picker-linked-leaf.is-nested', { hasText: '枢纽区' });
  await expect(hubLeaf).toContainText('数量 ×2');
  await expect(hubLeaf.locator('.picker-item-price')).toContainText('¥40.00 / 图 ×2');
  await hubLeaf.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 3 项 · 合计 ¥460.00');
  await expect(sgTarget.locator('.picker-item-price')).toContainText('已选 ¥80.00');
  await expect(sgTarget.locator('.picker-item-price')).toContainText('全部 ¥320.00');
  await expect(linkedRow.locator('.picker-item-price')).toContainText('已选 ¥460.00');
  await expect(packPicker.locator('.picker-item-price')).toContainText('已选 ¥460.00');
  await expect(packPicker).toContainText('已选 3/8 项');

  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();

  // order rows keep the linked quantity, unit price and multiplied subtotal
  await expect(page.locator('.order-item-row')).toHaveCount(3);
  const putuoOrderRow = page.locator('.order-item-row', { hasText: '普托' });
  await expect(putuoOrderRow).toContainText('参考价 ¥100.00');
  await expect(page.getByLabel('普托 数量')).toHaveValue('2');
  await expect(page.getByLabel('普托 小计')).toHaveValue('200.00');
  const jingtuoOrderRow = page.locator('.order-item-row', { hasText: '精托' });
  await expect(jingtuoOrderRow).toContainText('参考价 ¥180.00');
  await expect(page.getByLabel('精托 数量')).toHaveValue('1');
  await expect(page.getByLabel('精托 小计')).toHaveValue('180.00');
  const hubOrderRow = page.locator('.order-item-row', { hasText: '枢纽区' });
  await expect(hubOrderRow).toContainText('参考价 ¥40.00');
  await expect(page.getByLabel('枢纽区 数量')).toHaveValue('2');
  await expect(page.getByLabel('枢纽区 小计')).toHaveValue('80.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥460.00');
  await expect(page.getByTestId('summary-total')).toHaveText('¥460.00');

  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥460.00');
  await expect(page.locator('.detail-table tbody tr')).toHaveCount(3);
  await expect(page.locator('.detail-table tbody tr', { hasText: '普托' })).toContainText('¥200.00');
  await expect(page.locator('.detail-table tbody tr', { hasText: '精托' })).toContainText('¥180.00');
  await expect(page.locator('.detail-table tbody tr', { hasText: '枢纽区' })).toContainText('¥80.00');

  // turning the target switch off updates the linked price back to quantity 1
  await navTo(page, '价目表管理');
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.getByRole('switch', { name: '关联时允许设置数量' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(hostCard.locator('.price-item-row', { hasText: '普托' })).not.toContainText('关联可设数量');
  await packRow.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  await expect(childRow).toContainText('关联：普托、四号谷地 ×2、精托');
  await expect(childRow.locator('.price-item-price')).toContainText('¥600.00');
  await expect(packRow.locator('.price-item-price')).toContainText('¥600.00');
});
