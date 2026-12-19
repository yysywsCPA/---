import { test, expect } from '@playwright/test';

test('price list hints: edit game, group and item hints inline and keep them after reload', async ({ page }) => {
  await page.goto('/#/price');
  const gameHead = page.locator('.price-game-head');
  await expect(gameHead.locator('.page-desc')).toContainText('《明日方舟：终末地》代肝价目');
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await expect(hostCard.locator('.group-note')).toContainText('按月计价，包含内容说明待按报价图片补充');
  const putuoRow = page.locator('.price-item-row', { hasText: '普托' });
  await expect(putuoRow.locator('.price-item-desc')).toContainText('包含内容：待按报价图片填写');
  await expect(putuoRow.locator('.price-item-desc')).toContainText('待按报价图片录入');

  // edit the game hint
  await page.getByRole('button', { name: '编辑游戏提示 终末地' }).click();
  let modal = page.locator('.modal-card');
  await expect(modal.locator('.modal-title')).toHaveText('编辑游戏提示 · 终末地');
  await expect(modal.locator('#hint-primary')).toHaveValue(/终末地/);
  await modal.locator('#hint-primary').fill('《明日方舟：终末地》1.7 代肝价目说明（已编辑）');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('.toast').last()).toContainText('价目提示已更新');
  await expect(gameHead.locator('.page-desc')).toHaveText('《明日方舟：终末地》1.7 代肝价目说明（已编辑）');

  // edit the group hint (e.g. 按月计价…)
  await page.getByRole('button', { name: '编辑分组提示 托管' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('.modal-title')).toHaveText('编辑分组提示 · 托管');
  await expect(modal.locator('#hint-primary')).toHaveValue(/按月计价/);
  await modal.locator('#hint-primary').fill('按月计价；包含内容与加急规则见各项目说明');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(hostCard.locator('.group-note')).toHaveText('按月计价；包含内容与加急规则见各项目说明');

  // edit item description + note
  await page.getByRole('button', { name: '编辑提示 普托' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('.modal-title')).toHaveText('编辑项目提示 · 普托');
  await expect(modal.locator('#hint-primary')).toHaveValue('包含内容：待按报价图片填写');
  await expect(modal.locator('#hint-secondary')).toHaveValue('待按报价图片录入');
  await modal.locator('#hint-primary').fill('日常+物资调度+信用商店+帝江号收菜');
  await modal.locator('#hint-secondary').fill('按月计价；可指定角色养成');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(putuoRow.locator('.price-item-desc')).toHaveText('日常+物资调度+信用商店+帝江号收菜 · 按月计价；可指定角色养成');
  await expect(putuoRow.locator('.price-item-desc')).not.toContainText('待按报价图片');

  // Esc / cancel discards changes
  await page.getByRole('button', { name: '编辑提示 普托' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('临时修改不应保存');
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();
  await expect(putuoRow.locator('.price-item-desc')).toContainText('日常+物资调度+信用商店+帝江号收菜');
  await expect(putuoRow.locator('.price-item-desc')).not.toContainText('临时修改');

  // clear a hint: 地图收集 group hint removed, link turns into 添加提示; reload keeps edits
  await page.getByRole('button', { name: '编辑分组提示 地图收集' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  const mapCard = page.locator('.group-card', { hasText: '地图收集' });
  await expect(mapCard.locator('.group-note')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '编辑分组提示 地图收集' })).toHaveText('添加提示');

  await page.reload();
  await expect(page.locator('.price-game-head .page-desc')).toHaveText('《明日方舟：终末地》1.7 代肝价目说明（已编辑）');
  await expect(page.locator('.group-card', { hasText: '托管' }).locator('.group-note')).toHaveText('按月计价；包含内容与加急规则见各项目说明');
  await expect(page.locator('.price-item-row', { hasText: '普托' }).locator('.price-item-desc')).toHaveText(
    '日常+物资调度+信用商店+帝江号收菜 · 按月计价；可指定角色养成',
  );
  await expect(page.locator('.group-card', { hasText: '地图收集' }).locator('.group-note')).toHaveCount(0);

  // stored in local data settings of the price list
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('gongzuo-shenghuo-app:v1') || '{}'));
  expect(stored.data.games.find((g: { name: string }) => g.name === '终末地').note).toBe('《明日方舟：终末地》1.7 代肝价目说明（已编辑）');
  expect(stored.data.groups.find((g: { name: string }) => g.name === '托管').note).toBe('按月计价；包含内容与加急规则见各项目说明');
  expect(stored.data.items.find((i: { name: string }) => i.name === '普托').description).toBe('日常+物资调度+信用商店+帝江号收菜');
});
