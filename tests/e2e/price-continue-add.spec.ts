import { test, expect } from '@playwright/test';

test('price list: creating an item or sub-item can continue with the next one without closing the modal', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { hasText: '托管' });

  // 1) 连续添加普通项目：保存并继续添加后弹窗保持打开、已填内容清空
  await hostCard.getByRole('button', { name: '添加项目' }).click();
  let modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  await expect(modal.locator('#item-name')).toHaveValue('');
  await modal.locator('#item-name').fill('连续项目一');
  await modal.locator('#item-price').fill('10');
  await modal.locator('#item-unit').fill('次');
  await modal.locator('#item-desc').fill('第一个说明');
  await modal.getByTestId('item-save-continue').click();
  await expect(modal).toBeVisible();
  await expect(page.locator('.toast').filter({ hasText: '可继续添加下一个' }).last()).toBeVisible();
  await expect(modal.locator('#item-name')).toHaveValue('');
  await expect(modal.locator('#item-price')).toHaveValue('');
  await expect(modal.locator('#item-desc')).toHaveValue('');
  await expect(modal.locator('#item-unit')).toHaveValue('次');
  await expect(modal.locator('#item-group')).toHaveValue(/.+/);

  // 第二个项目继续使用同一弹窗
  await modal.locator('#item-name').fill('连续项目二');
  await modal.locator('#item-price').fill('20');
  await modal.getByTestId('item-save-continue').click();
  await expect(modal).toBeVisible();
  await expect(modal.locator('#item-name')).toHaveValue('');

  await modal.locator('#item-name').fill('连续项目三');
  await modal.locator('#item-price').fill('30');
  await modal.getByRole('button', { name: '保存', exact: true }).click();
  await expect(modal).toBeHidden();
  await expect(hostCard.locator('.price-item-row', { hasText: '连续项目一' })).toContainText('¥10.00');
  await expect(hostCard.locator('.price-item-row', { hasText: '连续项目二' })).toContainText('¥20.00');
  await expect(hostCard.locator('.price-item-row', { hasText: '连续项目三' })).toContainText('¥30.00');

  // 2) 连续添加子项：展开四号谷地后连续添加两个子区域
  const mapCard = page.locator('.group-card', { hasText: '地图收集' });
  const sihaoRow = mapCard.locator('.price-item-row', { hasText: '四号谷地' });
  await sihaoRow.getByRole('button', { name: '展开子项 四号谷地' }).click();
  const children = page.getByTestId(/^price-children-/).filter({ hasText: '枢纽区' });
  await expect(children.locator('.price-item-row.child-row')).toHaveCount(6);
  await sihaoRow.getByRole('button', { name: '添加子区域' }).click();
  modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  await expect(modal.locator('.static-field')).toContainText('四号谷地');
  await modal.locator('#item-name').fill('新子区域一');
  await modal.locator('#item-price').fill('5');
  await modal.getByTestId('item-save-continue').click();
  await expect(modal).toBeVisible();
  await expect(page.locator('.toast').filter({ hasText: '可继续添加下一个' }).last()).toBeVisible();
  await expect(modal.locator('#item-name')).toHaveValue('');
  await expect(modal.locator('#item-price')).toHaveValue('');
  await expect(modal.locator('.static-field')).toContainText('四号谷地');

  await modal.locator('#item-name').fill('新子区域二');
  await modal.locator('#item-price').fill('6');
  await modal.getByTestId('item-save-continue').click();
  await expect(modal).toBeVisible();
  await modal.locator('#item-name').fill('新子区域三');
  await modal.locator('#item-price').fill('7');
  await modal.getByRole('button', { name: '保存', exact: true }).click();
  await expect(modal).toBeHidden();

  await expect(children.locator('.price-item-row.child-row')).toHaveCount(9);
  await expect(children.locator('.price-item-row', { hasText: '新子区域一' })).toContainText('¥5.00');
  await expect(children.locator('.price-item-row', { hasText: '新子区域二' })).toContainText('¥6.00');
  await expect(children.locator('.price-item-row', { hasText: '新子区域三' })).toContainText('¥7.00');
  // 父组合项合计实时更新（原 160 + 5 + 6 + 7 = 178）
  await expect(sihaoRow.locator('.price-item-price')).toContainText('¥178.00');

  // 编辑已有项目时不出现“保存并继续添加”
  const firstRow = hostCard.locator('.price-item-row', { hasText: '连续项目一' });
  await firstRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('.modal-title')).toHaveText('编辑价目项目');
  await expect(modal.getByTestId('item-save-continue')).toHaveCount(0);
  await modal.getByRole('button', { name: '取消' }).click();
});
