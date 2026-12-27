import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: linked targets with allowLinkedChildSelection let the linker choose which sub-items are included, and picker/orders follow the selection', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { hasText: '托管' });

  // 普托 price 100 (no sub-item selection switch)
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('100');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  // 四号谷地: enable "allow choosing sub-items when linked"; 武陵 keeps it off (independent per project)
  const mapCard = page.locator('.group-card', { hasText: '地图收集' });
  const sgRow = mapCard.locator('.price-item-row', { hasText: '四号谷地' });
  await sgRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByRole('switch', { name: '关联时允许选择子项目' })).toHaveAttribute('aria-checked', 'false');
  await modal.getByRole('switch', { name: '关联时允许选择子项目' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(sgRow).toContainText('关联可选子项');
  await expect(sgRow.locator('.price-item-price')).toContainText('¥160.00');
  await expect(mapCard.locator('.price-item-row', { hasText: '武陵' })).not.toContainText('关联可选子项');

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

  // add linked sub-item: 普托 + only 枢纽区 & 供能高地 from 四号谷地 (2 of 6 sub-items)
  await packRow.getByRole('button', { name: '添加子项' }).click();
  modal = page.locator('.modal-card');
  const linkOptions = modal.getByTestId('item-link-options');
  const hint = modal.getByTestId('item-link-hint');
  await linkOptions.locator('.item-link-option', { hasText: '托管 · 普托' }).locator('input[type=checkbox]').check();
  await expect(modal.locator('.item-link-children')).toHaveCount(0);

  const sgOption = linkOptions.locator('.item-link-option', { hasText: '地图收集 · 四号谷地' });
  await sgOption.locator('.item-link-option-main input[type=checkbox]').check();
  const childPicker = sgOption.locator('.item-link-children');
  await expect(childPicker).toBeVisible();
  await expect(childPicker).toContainText('已选 6/6');
  await expect(childPicker.locator('.item-link-child-option')).toHaveCount(6);
  await expect(hint).toContainText('四号谷地（已选 6/6 子项）');
  await expect(hint).toContainText('¥260.00');

  // uncheck the other four sub-items, leaving 枢纽区 (40) + 供能高地 (20)
  for (const name of ['阿伯莉采石场', '谷地通道', '源石研究园', '矿脉园区']) {
    await childPicker.locator('.item-link-child-option', { hasText: name }).locator('input[type=checkbox]').uncheck();
  }
  await expect(childPicker).toContainText('已选 2/6');
  await expect(hint).toContainText('四号谷地（已选 2/6 子项）');
  await expect(hint).toContainText('¥160.00');

  // 武陵 has the switch off, so it shows no sub-item picker and link price stays full
  const wlOption = linkOptions.locator('.item-link-option', { hasText: '地图收集 · 武陵' });
  await wlOption.locator('.item-link-option-main input[type=checkbox]').check();
  await expect(wlOption.locator('.item-link-children')).toHaveCount(0);
  await expect(hint).toContainText('¥525.00');
  await wlOption.locator('.item-link-option-main input[type=checkbox]').uncheck();
  await expect(hint).toContainText('¥160.00');

  await modal.locator('#item-name').fill('开荒内容');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(packRow.locator('.price-item-price')).toContainText('¥160.00');

  await packRow.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  const childRow = packCard.locator('.price-children .child-row', { hasText: '开荒内容' });
  await expect(childRow.locator('.price-item-price')).toContainText('¥160.00');
  await expect(childRow).toContainText('关联：普托、四号谷地（已选 2/6 子项）');

  // editing keeps the selected sub-items
  await childRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  const editSgOption = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '地图收集 · 四号谷地' });
  const editChildPicker = editSgOption.locator('.item-link-children');
  await expect(editChildPicker).toContainText('已选 2/6');
  await expect(editChildPicker.locator('.item-link-child-option', { hasText: '枢纽区' }).locator('input[type=checkbox]')).toBeChecked();
  await expect(editChildPicker.locator('.item-link-child-option', { hasText: '供能高地' }).locator('input[type=checkbox]')).toBeChecked();
  await expect(editChildPicker.locator('.item-link-child-option', { hasText: '阿伯莉采石场' }).locator('input[type=checkbox]')).not.toBeChecked();
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // order picker shows only the chosen sub-items under the linked target
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('子项选择客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const foot = page.getByTestId('picker-foot-info');
  const packPicker = picker.locator('.picker-item-parent', { hasText: '开荒套餐A' });
  await expect(packPicker.locator('.picker-item-price')).toContainText('全部 ¥160.00');
  await expect(packPicker).toContainText('已选 0/3 项');
  await packPicker.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  const linkedRow = picker.locator('.picker-linked-parent', { hasText: '开荒内容' });
  await expect(linkedRow).toContainText('关联：普托、四号谷地（已选 2/6 子项）');
  await expect(linkedRow.locator('.picker-item-price')).toContainText('全部 ¥160.00');
  await linkedRow.getByRole('button', { name: '展开子项 开荒内容' }).click();
  const linkedContent = picker.locator('.picker-linked-content');
  const sgTarget = linkedContent.locator('.picker-linked-target', { hasText: '四号谷地' });
  await expect(sgTarget.locator('.picker-item-price')).toContainText('全部 ¥60.00');
  await expect(sgTarget).toContainText('已选 0/2 项');
  await expect(sgTarget.getByRole('button', { name: '展开子项 四号谷地' })).toBeVisible();
  await sgTarget.getByRole('button', { name: '展开子项 四号谷地' }).click();
  const nestedLeaves = linkedContent.locator('.picker-linked-leaf.is-nested');
  await expect(nestedLeaves).toHaveCount(2);
  await expect(nestedLeaves.filter({ hasText: '枢纽区' })).toBeVisible();
  await expect(nestedLeaves.filter({ hasText: '供能高地' })).toBeVisible();
  await expect(linkedContent).not.toContainText('阿伯莉采石场');

  await sgTarget.locator('input[type=checkbox]').first().check();
  await expect(foot).toContainText('已选 2 项 · 合计 ¥60.00');
  await expect(linkedRow.locator('.picker-item-price')).toContainText('已选 ¥60.00');
  await expect(linkedRow.locator('.picker-item-price')).toContainText('全部 ¥160.00');
  const putuoLeaf = linkedContent.locator('.picker-linked-leaf', { hasText: '托管 · 普托' });
  await putuoLeaf.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 3 项 · 合计 ¥160.00');
  await expect(packPicker.locator('.picker-item-price')).toContainText('已选 ¥160.00');
  await expect(packPicker).toContainText('已选 3/3 项');

  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator('.order-item-row')).toHaveCount(3);
  await expect(page.locator('.order-item-row', { hasText: '普托' })).toContainText('参考价 ¥100.00');
  await expect(page.locator('.order-item-row', { hasText: '枢纽区' })).toContainText('参考价 ¥40.00');
  await expect(page.locator('.order-item-row', { hasText: '供能高地' })).toContainText('参考价 ¥20.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥160.00');
  await expect(page.getByTestId('summary-total')).toHaveText('¥160.00');

  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥160.00');
  await expect(page.locator('.detail-table tbody tr')).toHaveCount(3);
  await expect(page.locator('.detail-table')).toContainText('普托');
  await expect(page.locator('.detail-table')).toContainText('枢纽区');
  await expect(page.locator('.detail-table')).toContainText('供能高地');
  await expect(page.locator('.detail-table')).not.toContainText('阿伯莉采石场');

  // turning the target switch off ignores/clears the selection and includes the full bundle again
  await navTo(page, '价目表管理');
  await mapCard.locator('.price-item-row', { hasText: '四号谷地' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.getByRole('switch', { name: '关联时允许选择子项目' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mapCard.locator('.price-item-row', { hasText: '四号谷地' })).not.toContainText('关联可选子项');
  await packRow.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  await expect(childRow).toContainText('关联：普托、四号谷地');
  await expect(childRow).not.toContainText('已选 2/6 子项');
  await expect(childRow.locator('.price-item-price')).toContainText('¥260.00');
  await expect(packRow.locator('.price-item-price')).toContainText('¥260.00');
});
