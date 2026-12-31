import { test, expect } from '@playwright/test';

test('price list: editing price / unit on a linked target row only applies to that link, not the target project in its own group', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { has: page.locator('.group-title', { hasText: '托管' }) });
  // 精托：128 / 月
  await hostCard.locator('.price-item-row', { hasText: '精托' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('128');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(hostCard.locator('.price-item-row', { hasText: '精托' }).locator('.price-item-price')).toContainText('¥128.00 / 月');

  // 开荒套餐 · 关联套餐 关联 精托
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('关联套餐');
  await modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '托管 · 精托' }).locator('.item-link-option-main input[type=checkbox]').check();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packRow = packCard.locator('.price-item-row', { hasText: '关联套餐' });
  await expect(packRow.locator('.price-item-price')).toContainText('¥128.00');

  // 展开关联套餐：关联项目行显示 128 / 月，点击「关联设置」只设置本次关联的价格与单位
  await packRow.getByRole('button', { name: '展开子项 关联套餐' }).click();
  const linkedRow = packCard.locator('.price-linked-target-row', { hasText: '精托' });
  await expect(linkedRow).toContainText('¥128.00 / 月');
  await linkedRow.getByRole('button', { name: '关联设置' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('.modal-title')).toHaveText('关联项目设置 · 精托');
  await expect(modal.getByTestId('linked-override-hint')).toContainText('不会修改「精托」在所属分组里的设置');
  await modal.getByRole('button', { name: '自定义价格' }).click();
  await modal.locator('#link-override-price').fill('88');
  await modal.getByRole('button', { name: '自定义单位' }).click();
  await modal.locator('#link-override-unit').fill('套');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  // 关联行与关联套餐使用自定义价格 / 单位
  await expect(linkedRow).toContainText('¥88.00 / 套');
  await expect(linkedRow).toContainText('自定义价格');
  await expect(linkedRow).toContainText('自定义单位：套');
  await expect(packRow.locator('.price-item-price')).toContainText('¥88.00');
  // 被关联项目「精托」在 托管 分组中的设置保持原样
  const jingtuRow = hostCard.locator('.price-item-row', { hasText: '精托' });
  await expect(jingtuRow.locator('.price-item-price')).toContainText('¥128.00 / 月');
  await expect(jingtuRow).not.toContainText('自定义');

  // 刷新后保留
  await page.reload();
  await expect(page.locator('.group-card', { has: page.locator('.group-title', { hasText: '托管' }) }).locator('.price-item-row', { hasText: '精托' }).locator('.price-item-price')).toContainText('¥128.00 / 月');
  const packRowAfter = page.locator('.group-card', { hasText: '开荒套餐' }).locator('.price-item-row', { hasText: '关联套餐' });
  await expect(packRowAfter.locator('.price-item-price')).toContainText('¥88.00');

  // 订单选择器与订单明细使用关联自定义价格 / 单位；精托本身仍为 128 / 月
  await page.locator('.nav-item', { hasText: '代肝订单' }).click();
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('关联设置客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  const packPick = picker.locator('.picker-item', { hasText: '关联套餐' });
  await expect(packPick.locator('.picker-item-price')).toContainText('¥88.00');
  await packPick.getByRole('button', { name: '展开子项 关联套餐' }).click();
  const linkedLeaf = picker.locator('.picker-linked-leaf', { hasText: '精托' });
  await expect(linkedLeaf.locator('.picker-item-price')).toContainText('¥88.00 / 套');
  await linkedLeaf.locator('input[type=checkbox]').check();
  const jingtuPick = picker.locator('.picker-item:not(.picker-item-parent):not(.picker-linked-leaf):not(.picker-child)', { hasText: '精托' });
  await expect(jingtuPick.locator('.picker-item-price')).toContainText('¥128.00');
  await jingtuPick.locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  const packOrderRow = page.locator('.order-item-row', { hasText: '参考价 ¥88.00 / 套' });
  await expect(packOrderRow).toHaveCount(1);
  await expect(page.locator('.order-item-row', { hasText: '参考价 ¥128.00 / 月' })).toHaveCount(1);
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥216.00');
  // 恢复跟随默认：关联行回到 128 / 月，精托本身仍为 128 / 月
  await page.locator('.nav-item', { hasText: '价目表管理' }).click();
  const packCard2 = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard2.locator('.price-item-row', { hasText: '关联套餐' }).getByRole('button', { name: '展开子项 关联套餐' }).click();
  const linkedRow2 = packCard2.locator('.price-linked-target-row', { hasText: '精托' });
  await linkedRow2.getByRole('button', { name: '关联设置' }).click();
  modal = page.locator('.modal-card');
  await modal.getByRole('button', { name: '恢复跟随默认' }).click();
  await expect(modal).toBeHidden();
  await expect(linkedRow2).toContainText('¥128.00 / 月');
  await expect(linkedRow2).not.toContainText('自定义');
  await expect(packCard2.locator('.price-item-row', { hasText: '关联套餐' }).locator('.price-item-price')).toContainText('¥128.00');
});

test('price list: linked target unit can be cleared per link, and total price is shown without unit after setting quantity', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { has: page.locator('.group-title', { hasText: '托管' }) });
  // 精托 128 / 月，开启“关联时允许设置数量”
  await hostCard.locator('.price-item-row', { hasText: '精托' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('128');
  await modal.getByRole('switch', { name: '关联时允许设置数量' }).click();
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
  await modal.locator('#item-name').fill('关联套餐');
  await modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '托管 · 精托' }).locator('.item-link-option-main input[type=checkbox]').check();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packRow = packCard.locator('.price-item-row', { hasText: '关联套餐' });
  await packRow.getByRole('button', { name: '展开子项 关联套餐' }).click();
  const linkedRow = packCard.locator('.price-linked-target-row', { hasText: '精托' });
  await expect(linkedRow.locator('.price-item-price')).toContainText('¥128.00 / 月');

  // 1) 在关联设置里删除单位（自定义单位留空）：关联行不显示单位，精托本身仍为 128 / 月
  await linkedRow.getByRole('button', { name: '关联设置' }).click();
  modal = page.locator('.modal-card');
  await modal.getByRole('button', { name: '自定义单位' }).click();
  await modal.locator('#link-override-unit').fill('');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(linkedRow.locator('.price-item-price')).toHaveText('¥128.00');
  await expect(linkedRow.locator('.price-item-price')).not.toContainText('/ 月');
  await expect(hostCard.locator('.price-item-row', { hasText: '精托' }).locator('.price-item-price')).toContainText('¥128.00 / 月');

  // 2) 自定义价格 100 / 套 + 数量 2：关联行展示总价 ¥200.00（不再带单位），精托本身仍为 128 / 月
  await linkedRow.getByRole('button', { name: '关联设置' }).click();
  modal = page.locator('.modal-card');
  await modal.getByRole('button', { name: '自定义价格' }).click();
  await modal.locator('#link-override-price').fill('100');
  await modal.getByRole('button', { name: '自定义单位' }).click();
  await modal.locator('#link-override-unit').fill('套');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(linkedRow.locator('.price-item-price')).toContainText('¥100.00 / 套');
  const qtyInput = linkedRow.getByLabel('关联 精托 数量');
  await qtyInput.fill('2');
  await expect(linkedRow.locator('.price-item-price')).toContainText('¥200.00');
  await expect(linkedRow.locator('.price-item-price')).not.toContainText('/ 套');
  await expect(linkedRow).toContainText('数量 ×2');
  await expect(packRow.locator('.price-item-price')).toContainText('¥200.00');
  await expect(hostCard.locator('.price-item-row', { hasText: '精托' }).locator('.price-item-price')).toContainText('¥128.00 / 月');
  await page.reload();
  const packRowAfter = page.locator('.group-card', { hasText: '开荒套餐' }).locator('.price-item-row', { hasText: '关联套餐' });
  await expect(packRowAfter.locator('.price-item-price')).toContainText('¥200.00');
  await expect(page.locator('.group-card', { has: page.locator('.group-title', { hasText: '托管' }) }).locator('.price-item-row', { hasText: '精托' }).locator('.price-item-price')).toContainText('¥128.00 / 月');

  // 3) 订单选择器中的关联项目：数量 2 时展示总价 ¥200.00（不带单位），加入订单后按总价与数量计算
  await page.locator('.nav-item', { hasText: '代肝订单' }).click();
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const packPick = picker.locator('.picker-item', { hasText: '关联套餐' });
  await packPick.getByRole('button', { name: '展开子项 关联套餐' }).click();
  const linkedLeaf = picker.locator('.picker-linked-leaf', { hasText: '精托' });
  await expect(linkedLeaf.locator('.picker-item-price')).toHaveText('¥200.00');
  await expect(linkedLeaf.locator('.picker-item-price')).not.toContainText('/');
  await expect(linkedLeaf).toContainText('数量 ×2');
  await linkedLeaf.locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  const orderRow = page.locator('.order-item-row', { hasText: '精托' });
  await expect(orderRow).toContainText('参考价 ¥100.00 / 套');
  await expect(orderRow.getByLabel('精托 数量')).toHaveValue('2');
  await expect(orderRow.getByLabel('精托 实际单价')).toHaveValue('100.00');
  await expect(orderRow.getByLabel('精托 小计')).toHaveValue('200.00');
});