import { test, expect } from '@playwright/test';
import { confirmDialogAction, navTo } from './helpers';

test('price list: 终末地 seed structure is visible', async ({ page }) => {
  await page.goto('/#/price');
  const game = page.locator('.game-item', { hasText: '终末地' });
  await expect(game).toContainText('5 个分组 · 36 个项目');
  const groups = page.locator('.group-card');
  await expect(groups).toHaveCount(5);
  for (const name of ['托管', '地图收集', '任务', '常驻活动', '基建']) {
    await expect(page.locator('.group-title', { hasText: name })).toBeVisible();
  }
  await expect(page.locator('.price-item-row', { hasText: '普托' })).toContainText('固定价');
  await expect(page.locator('.price-item-row', { hasText: '普托' })).toContainText('¥0.00');
  await expect(page.locator('.price-item-row', { hasText: '主线任务' })).toContainText('组合项 · 子项合计');
  await expect(page.locator('.price-item-row', { hasText: '主线任务' })).toContainText('暂无子项');
  await expect(page.locator('.price-item-row', { hasText: '主线任务' })).toContainText('/ 进程');
  await expect(page.locator('.price-item-row', { hasText: '支线任务' })).toContainText('组合项 · 子项合计');
  await expect(page.locator('.price-item-row', { hasText: '角色任务' })).toContainText('组合项 · 子项合计');
  await expect(page.locator('.price-item-row', { hasText: '基建毕业蓝图' })).toContainText('免费');
  // item / sub-item hint text is not rendered inline; only an edit button is kept
  await expect(page.locator('.price-item-desc')).toHaveCount(0);
  const seedRowTexts = (await page.locator('.price-item-row').allTextContents()).join('\n');
  expect(seedRowTexts).not.toContain('待按报价图片');
  expect(seedRowTexts).not.toContain('需据点升满');
  await expect(page.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑提示 普托' })).toBeVisible();
  await expect(page.locator('.price-item-row', { hasText: '基建毕业蓝图' }).getByRole('button', { name: '编辑提示 基建毕业蓝图' })).toBeVisible();
  await expect(page.locator('.price-item-row', { hasText: '蚀像寻遗' })).toBeVisible();
  await expect(page.locator('.price-item-row', { hasText: '烟火生缘' })).toBeVisible();
});

test('price list: game/group/item CRUD, reorder, disable, delete confirmations', async ({ page }) => {
  await page.goto('/#/price');

  // create game
  await page.getByRole('button', { name: '新建游戏分类' }).first().click();
  let modal = page.locator('.modal-card');
  await modal.locator('#game-name').fill('测试游戏');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const gameRow = page.locator('.game-item', { hasText: '测试游戏' });
  await expect(gameRow).toBeVisible();
  await expect(gameRow).toContainText('0 个分组 · 0 个项目');
  await gameRow.locator('.game-item-select').click();
  await expect(page.locator('.price-detail')).toContainText('该游戏还没有价目分组');

  // duplicate game name validation
  await page.getByRole('button', { name: '新建游戏分类' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#game-name').fill('终末地');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal.locator('.field-error')).toContainText('同名');
  await modal.getByRole('button', { name: '取消' }).click();

  // create group
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('分组A');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const groupCard = page.locator('.group-card', { hasText: '分组A' });
  await expect(groupCard).toBeVisible();
  await expect(groupCard).toContainText('该分组暂无价目项目');

  // add fixed item
  await groupCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('固定项目');
  await modal.locator('#item-price').fill('12.5');
  await modal.locator('#item-unit').fill('次');
  await modal.locator('#item-desc').fill('固定价说明');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  let fixedRow = page.locator('.price-item-row', { hasText: '固定项目' });
  await expect(fixedRow).toContainText('¥12.50');
  await expect(fixedRow).toContainText('/ 次');
  // description stored in data but not rendered inline; editable via the hint editor
  await expect(fixedRow).not.toContainText('固定价说明');
  await fixedRow.getByRole('button', { name: '编辑提示 固定项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#hint-primary')).toHaveValue('固定价说明');
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // edit fixed item
  await fixedRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#item-price')).toHaveValue('12.50');
  await modal.locator('#item-price').fill('20');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  fixedRow = page.locator('.price-item-row', { hasText: '固定项目' });
  await expect(fixedRow).toContainText('¥20.00');

  // add range item: validation min > max then valid
  await groupCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('范围项目');
  await modal.getByRole('button', { name: '范围价' }).click();
  await modal.locator('#item-min').fill('40');
  await modal.locator('#item-max').fill('30');
  await modal.locator('#item-unit').fill('个');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal.locator('.field-error')).toContainText('最低价不能高于最高价');
  await modal.locator('#item-min').fill('10');
  await modal.locator('#item-max').fill('30');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const rangeRow = page.locator('.price-item-row', { hasText: '范围项目' });
  await expect(rangeRow).toContainText('范围价');
  await expect(rangeRow).toContainText('¥10.00–¥30.00');

  // add free item
  await groupCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('免费项目');
  await modal.getByRole('button', { name: '免费', exact: true }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const freeRow = page.locator('.price-item-row', { hasText: '免费项目' });
  await expect(freeRow).toContainText('免费');
  await expect(freeRow.locator('.price-item-price')).toHaveText('免费');

  // reorder items: move free item up -> [固定项目, 免费项目, 范围项目]
  await freeRow.getByRole('button', { name: '项目上移' }).click();
  const names = await page.locator('.group-card', { hasText: '分组A' }).locator('.price-item-name').allTextContents();
  expect(names.map((n) => n.trim())).toEqual(['固定项目', '免费项目', '范围项目']);

  // disable range item, verify it is hidden in order item picker
  await page.locator('.price-item-row', { hasText: '范围项目' }).getByRole('switch', { name: '启用项目 范围项目' }).click();
  await expect(page.locator('.price-item-row', { hasText: '范围项目' })).toContainText('已停用');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-game').selectOption({ label: '测试游戏' });
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('.picker-item', { hasText: '固定项目' })).toBeVisible();
  await expect(modal.locator('.picker-item', { hasText: '免费项目' })).toBeVisible();
  await expect(modal.locator('.picker-item', { hasText: '范围项目' })).toHaveCount(0);
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // disable group -> picker is empty
  await navTo(page, '价目表管理');
  await page.locator('.game-item', { hasText: '测试游戏' }).locator('.game-item-select').click();
  await page.locator('.group-card', { hasText: '分组A' }).getByRole('switch', { name: '启用分组 分组A' }).click();
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-game').selectOption({ label: '测试游戏' });
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  modal = page.locator('.modal-card');
  await expect(modal).toContainText('该游戏暂无可用价目项目');
  await modal.getByRole('button', { name: '取消' }).click();

  // back to price list, re-enable group and range item
  await navTo(page, '价目表管理');
  await page.locator('.game-item', { hasText: '测试游戏' }).locator('.game-item-select').click();
  await page.locator('.group-card', { hasText: '分组A' }).getByRole('switch', { name: '启用分组 分组A' }).click();
  await page.locator('.price-item-row', { hasText: '范围项目' }).getByRole('switch', { name: '启用项目 范围项目' }).click();

  // delete item requires confirmation and mentions snapshot
  const deleteFree = page.locator('.price-item-row', { hasText: '免费项目' }).getByRole('button', { name: '删除项目' });
  await deleteFree.click();
  await expect(page.locator('.confirm-card')).toContainText('历史订单已保留价格快照');
  await page.locator('.confirm-card').getByRole('button', { name: '取消' }).click();
  await expect(page.locator('.price-item-row', { hasText: '免费项目' })).toBeVisible();
  await deleteFree.click();
  await confirmDialogAction(page, '确认删除');
  await expect(page.locator('.price-item-row', { hasText: '免费项目' })).toHaveCount(0);

  // delete group
  await page.locator('.group-card', { hasText: '分组A' }).getByRole('button', { name: '删除分组' }).click();
  const groupConfirm = page.locator('.confirm-card');
  await expect(groupConfirm).toContainText('历史订单已保留价格快照');
  await expect(groupConfirm).toContainText('2 个价目项目');
  await groupConfirm.getByRole('button', { name: '确认删除' }).click();
  await expect(groupConfirm).toBeHidden();
  await expect(page.locator('.group-card', { hasText: '分组A' })).toHaveCount(0);
  await expect(page.locator('.price-detail')).toContainText('该游戏还没有价目分组');

  // delete game
  await page.locator('.game-item', { hasText: '测试游戏' }).getByRole('button', { name: '删除游戏分类' }).click();
  const gameConfirm = page.locator('.confirm-card');
  await expect(gameConfirm).toContainText('历史订单已保留价格快照');
  await gameConfirm.getByRole('button', { name: '确认删除' }).click();
  await expect(gameConfirm).toBeHidden();
  await expect(page.locator('.game-item', { hasText: '测试游戏' })).toHaveCount(0);
});

test('price list: game reorder and group reorder', async ({ page }) => {
  await page.goto('/#/price');
  for (const name of ['游戏B', '游戏C']) {
    await page.getByRole('button', { name: '新建游戏分类' }).first().click();
    const modal = page.locator('.modal-card');
    await modal.locator('#game-name').fill(name);
    await modal.getByRole('button', { name: '保存' }).click();
    await expect(modal).toBeHidden();
  }
  // 游戏C 上移 -> [终末地, 游戏C, 游戏B]
  await page.locator('.game-item', { hasText: '游戏C' }).getByRole('button', { name: '上移' }).click();
  const gameNames = await page.locator('.game-item-name').allTextContents();
  expect(gameNames.map((n) => n.replace('已停用', '').trim())).toEqual(['终末地', '游戏C', '游戏B']);

  // group reorder inside 终末地: 基建 上移 -> [托管, 地图收集, 任务, 基建, 常驻活动]
  await page.locator('.game-item', { hasText: '终末地' }).locator('.game-item-select').click();
  await page.locator('.group-card', { hasText: '基建' }).getByRole('button', { name: '分组上移' }).click();
  const groupNames = await page.locator('.group-title').allTextContents();
  expect(groupNames.map((n) => n.trim())).toEqual(['托管', '地图收集', '任务', '基建', '常驻活动']);
});
