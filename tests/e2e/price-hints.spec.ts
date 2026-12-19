import { test, expect } from '@playwright/test';

test('price list: item / sub-item hints are hidden inline with only edit buttons, while game / group hints remain editable and saved item hints reopen in the editor', async ({ page }) => {
  await page.goto('/#/price');
  const gameHead = page.locator('.price-game-head');
  await expect(gameHead.locator('.page-desc')).toContainText('《明日方舟：终末地》代肝价目');
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await expect(hostCard.locator('.group-note')).toContainText('按月计价，包含内容说明待按报价图片补充');
  const putuoRow = page.locator('.price-item-row', { hasText: '普托' });
  // no default placeholder hints on item / sub-item rows, only edit buttons
  await expect(page.locator('.price-item-desc')).toHaveCount(0);
  const initialRowText = (await page.locator('.price-item-row').allTextContents()).join('\n');
  expect(initialRowText).not.toContain('待按报价图片');
  expect(initialRowText).not.toContain('包含内容：待按报价图片填写');
  expect(initialRowText).not.toContain('需据点升满');
  await expect(putuoRow.getByRole('button', { name: '编辑提示 普托' })).toBeVisible();
  // expand map bundle: child rows also have no inline hint, only edit button
  const mapCard = page.locator('.group-card', { hasText: '地图收集' });
  await mapCard.locator('.price-item-row', { hasText: '四号谷地' }).getByRole('button', { name: '展开子项 四号谷地' }).click();
  const childRow = page.locator('.price-item-row.child-row', { hasText: '枢纽区' });
  await expect(childRow).toBeVisible();
  await expect(childRow.getByRole('button', { name: '编辑提示 枢纽区' })).toBeVisible();
  await expect(page.locator('.price-item-desc')).toHaveCount(0);

  // edit the game hint (kept visible under the game title)
  await page.getByRole('button', { name: '编辑游戏提示 终末地' }).click();
  let modal = page.locator('.modal-card');
  await expect(modal.locator('.modal-title')).toHaveText('编辑游戏提示 · 终末地');
  await expect(modal.locator('#hint-primary')).toHaveValue(/终末地/);
  await modal.locator('#hint-primary').fill('《明日方舟：终末地》1.7 代肝价目说明（已编辑）');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('.toast').filter({ hasText: '价目提示已更新' })).toBeVisible();
  await expect(gameHead.locator('.page-desc')).toHaveText('《明日方舟：终末地》1.7 代肝价目说明（已编辑）');

  // edit the group hint
  await page.getByRole('button', { name: '编辑分组提示 托管' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('.modal-title')).toHaveText('编辑分组提示 · 托管');
  await modal.locator('#hint-primary').fill('按月计价；包含内容与加急规则见各项目说明');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(hostCard.locator('.group-note')).toHaveText('按月计价；包含内容与加急规则见各项目说明');

  // item hint modal starts empty (seed placeholder content removed)
  await page.getByRole('button', { name: '编辑提示 普托' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('.modal-title')).toHaveText('编辑项目提示 · 普托');
  await expect(modal.locator('#hint-primary')).toHaveValue('');
  await expect(modal.locator('#hint-secondary')).toHaveValue('');
  await modal.locator('#hint-primary').fill('日常+物资调度+信用商店+帝江号收菜');
  await modal.locator('#hint-secondary').fill('按月计价；可指定角色养成');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  // saved content is NOT shown inline on the row; row only keeps the edit button
  await expect(putuoRow.locator('.price-item-desc')).toHaveCount(0);
  await expect(putuoRow).not.toContainText('日常+物资调度+信用商店+帝江号收菜');
  await expect(putuoRow.getByRole('button', { name: '编辑提示 普托' })).toBeVisible();
  // reopening the editor shows the saved hint
  await page.getByRole('button', { name: '编辑提示 普托' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#hint-primary')).toHaveValue('日常+物资调度+信用商店+帝江号收菜');
  await expect(modal.locator('#hint-secondary')).toHaveValue('按月计价；可指定角色养成');
  // cancel discards changes
  await modal.locator('#hint-primary').fill('临时修改不应保存');
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();
  await page.getByRole('button', { name: '编辑提示 普托' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#hint-primary')).toHaveValue('日常+物资调度+信用商店+帝江号收菜');
  await modal.getByRole('button', { name: '取消' }).click();

  // sub-item hint can also be edited and is also hidden inline
  await childRow.getByRole('button', { name: '编辑提示 枢纽区' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#hint-primary')).toHaveValue('');
  await modal.locator('#hint-primary').fill('子区域包含内容说明');
  await modal.locator('#hint-secondary').fill('子区域备注');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(childRow).not.toContainText('子区域包含内容说明');
  await expect(page.locator('.price-item-desc')).toHaveCount(0);
  await childRow.getByRole('button', { name: '编辑提示 枢纽区' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#hint-primary')).toHaveValue('子区域包含内容说明');
  await expect(modal.locator('#hint-secondary')).toHaveValue('子区域备注');
  await modal.getByRole('button', { name: '取消' }).click();

  // clear a group hint: link turns into 添加提示
  await page.getByRole('button', { name: '编辑分组提示 地图收集' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('.group-card', { hasText: '地图收集' }).locator('.group-note')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '编辑分组提示 地图收集' })).toHaveText('添加提示');

  // reload keeps game / group edits and hidden item hints (still accessible via edit buttons)
  await page.reload();
  await expect(page.locator('.price-game-head .page-desc')).toHaveText('《明日方舟：终末地》1.7 代肝价目说明（已编辑）');
  await expect(page.locator('.group-card', { hasText: '托管' }).locator('.group-note')).toHaveText('按月计价；包含内容与加急规则见各项目说明');
  await expect(page.locator('.price-item-desc')).toHaveCount(0);
  expect((await page.locator('.price-item-row').allTextContents()).join('\n')).not.toContain('日常+物资调度+信用商店+帝江号收菜');
  await page.getByRole('button', { name: '编辑提示 普托' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#hint-primary')).toHaveValue('日常+物资调度+信用商店+帝江号收菜');
  await expect(modal.locator('#hint-secondary')).toHaveValue('按月计价；可指定角色养成');
  await modal.getByRole('button', { name: '取消' }).click();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('gongzuo-shenghuo-app:v1') || '{}'));
  expect(stored.data.games.find((g: { name: string }) => g.name === '终末地').note).toBe('《明日方舟：终末地》1.7 代肝价目说明（已编辑）');
  expect(stored.data.groups.find((g: { name: string }) => g.name === '托管').note).toBe('按月计价；包含内容与加急规则见各项目说明');
  expect(stored.data.items.find((i: { name: string }) => i.name === '普托').description).toBe('日常+物资调度+信用商店+帝江号收菜');
  expect(stored.data.items.find((i: { name: string }) => i.name === '枢纽区').description).toBe('子区域包含内容说明');
});
