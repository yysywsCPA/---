import { test, expect } from '@playwright/test';
import { confirmDialogAction, navTo } from './helpers';

test('map collection: big regions expand to subregions, subregion prices sum into the big-region price, and orders snapshot the sum', async ({ page }) => {
  await page.goto('/#/price');
  const mapGroup = page.locator('.group-card', { hasText: '地图收集' });
  await expect(mapGroup).toBeVisible();
  const sgRow = mapGroup.locator('.price-item-row', { hasText: '四号谷地' });
  const wlRow = mapGroup.locator('.price-item-row', { hasText: '武陵' }).first();
  await expect(sgRow).toContainText('组合项 · 子项合计');
  await expect(sgRow).toContainText('6 个子项');
  await expect(sgRow.locator('.price-item-price')).toContainText('¥160.00');
  await expect(wlRow).toContainText('组合项 · 子项合计');
  await expect(wlRow).toContainText('12 个子项');
  await expect(wlRow.locator('.price-item-price')).toContainText('¥365.00');
  // children are collapsed by default
  await expect(mapGroup.locator('.price-children')).toHaveCount(0);

  // expand 四号谷地: subregions and prices become visible
  await sgRow.getByRole('button', { name: '展开子项 四号谷地' }).click();
  const sgChildren = mapGroup.locator('.price-children').first();
  await expect(sgChildren).toBeVisible();
  await expect(sgChildren.locator('.child-row')).toHaveCount(6);
  await expect(sgChildren.locator('.child-row', { hasText: '枢纽区' }).locator('.price-item-price')).toContainText('¥40.00');
  await expect(sgChildren.locator('.child-row', { hasText: '阿伯莉采石场' }).locator('.price-item-price')).toContainText('¥30.00');
  await expect(sgChildren.locator('.child-row', { hasText: '矿脉园区' }).locator('.price-item-price')).toContainText('¥30.00');

  // edit a subregion price: 40 -> 50, big region total becomes 170
  await sgChildren.locator('.child-row', { hasText: '枢纽区' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await expect(modal).toContainText('所属组合项');
  await expect(modal).toContainText('四号谷地');
  await expect(modal.locator('#item-unit')).toHaveValue('图');
  await expect(modal.locator('#item-price')).toHaveValue('40.00');
  await modal.locator('#item-price').fill('50');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(sgChildren.locator('.child-row', { hasText: '枢纽区' }).locator('.price-item-price')).toContainText('¥50.00');
  await expect(sgRow.locator('.price-item-price')).toContainText('¥170.00');

  // disabling a subregion removes it from the sum; enabling restores it
  await sgChildren.locator('.child-row', { hasText: '枢纽区' }).getByRole('switch', { name: '启用项目 枢纽区' }).click();
  await expect(sgRow.locator('.price-item-price')).toContainText('¥120.00');
  await sgChildren.locator('.child-row', { hasText: '枢纽区' }).getByRole('switch', { name: '启用项目 枢纽区' }).click();
  await expect(sgRow.locator('.price-item-price')).toContainText('¥170.00');

  // add a subregion: default unit inherits 图, price adds to the big region
  await sgRow.getByRole('button', { name: '添加子区域' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('.static-field')).toContainText('四号谷地');
  await expect(modal.locator('#item-unit')).toHaveValue('图');
  await modal.locator('#item-name').fill('测试子区域');
  await modal.locator('#item-price').fill('10');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(sgRow.locator('.price-item-price')).toContainText('¥180.00');
  await expect(sgChildren.locator('.child-row')).toHaveCount(7);
  // move the new subregion up within its parent
  await sgChildren.locator('.child-row', { hasText: '测试子区域' }).getByRole('button', { name: '项目上移' }).click();
  const childNames = await sgChildren.locator('.child-row .price-item-name').allTextContents();
  expect(childNames.map((n) => n.trim())).toEqual(['枢纽区', '供能高地', '阿伯莉采石场', '谷地通道', '源石研究园', '测试子区域', '矿脉园区']);

  // delete subregion -> sum recalculated, confirmation mentions snapshot
  await sgChildren.locator('.child-row', { hasText: '测试子区域' }).getByRole('button', { name: '删除项目' }).click();
  await expect(page.locator('.confirm-card')).toContainText('历史订单已保留价格快照');
  await confirmDialogAction(page, '确认删除');
  await expect(sgRow.locator('.price-item-price')).toContainText('¥170.00');
  await expect(sgChildren.locator('.child-row')).toHaveCount(6);

  // create a new bundle parent directly, then add one subregion -> price 25
  await page.locator('.group-card', { hasText: '地图收集' }).getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('新大区');
  await modal.getByRole('switch', { name: '价格由子项目合计' }).click();
  await modal.locator('#item-unit').fill('图');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const newRow = page.locator('.price-item-row', { hasText: '新大区' });
  await expect(newRow).toContainText('组合项 · 子项合计');
  await expect(newRow).toContainText('暂无子项');
  await expect(newRow.locator('.price-item-price')).toContainText('¥0.00');
  await newRow.getByRole('button', { name: '添加子区域' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('新子区');
  await modal.locator('#item-price').fill('25');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(newRow.locator('.price-item-price')).toContainText('¥25.00');
  await newRow.getByRole('button', { name: '展开子项 新大区' }).click();
  await expect(page.locator('.price-item-row.child-row', { hasText: '新子区' }).locator('.price-item-price')).toContainText('¥25.00');

  // item picker: big region can be expanded to choose subregions, with live selected total
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('大区客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const parentPicker = picker.locator('.picker-item-parent', { hasText: '四号谷地' });
  await expect(parentPicker).toContainText('组合项 · 子项合计');
  await expect(parentPicker.locator('.picker-item-price')).toContainText('¥170.00');
  // children are collapsed by default
  await expect(picker.locator('.picker-child')).toHaveCount(0);
  await parentPicker.getByRole('button', { name: '展开子项 四号谷地' }).click();
  await expect(picker.locator('.picker-child', { hasText: '枢纽区' }).locator('.picker-item-price')).toContainText('¥50.00');
  await expect(picker.locator('.picker-children')).toContainText('阿伯莉采石场');
  // choose two specific subregions: 50 + 20 = 70, calculated live
  await picker.locator('.picker-child', { hasText: '枢纽区' }).locator('input[type=checkbox]').check();
  await picker.locator('.picker-child', { hasText: '供能高地' }).locator('input[type=checkbox]').check();
  await expect(page.getByTestId('picker-foot-info')).toContainText('已选 2 项 · 合计 ¥70.00');
  await expect(parentPicker.locator('.picker-item-price')).toContainText('已选 ¥70.00');
  await expect(parentPicker).toContainText('已选 2/6 项');
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator('.order-item-row')).toHaveCount(2);
  const itemRow = page.locator('.order-item-row', { hasText: '枢纽区' });
  await expect(itemRow).toContainText('参考价 ¥50.00');
  await expect(itemRow.locator('.oi-ref')).toContainText('地图收集');
  await expect(page.locator('.order-item-row', { hasText: '供能高地' })).toContainText('参考价 ¥20.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥70.00');
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥70.00');
  await expect(page.locator('.detail-table')).toContainText('枢纽区');
  await expect(page.locator('.detail-table')).toContainText('供能高地');
});
