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

  // sub-item hint in a map group is edited and shown inline next to its name
  await childRow.getByRole('button', { name: '编辑提示 枢纽区' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#hint-primary')).toHaveValue('');
  await modal.locator('#hint-primary').fill('子区域包含内容说明');
  await modal.locator('#hint-secondary').fill('子区域备注');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(childRow.locator('.price-item-hint')).toBeVisible();
  await expect(childRow.locator('.price-item-hint')).toHaveText('子区域包含内容说明 · 子区域备注');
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
  // map sub-item hint stays visible inline after reload
  await page.locator('.group-card', { hasText: '地图收集' }).locator('.price-item-row', { hasText: '四号谷地' }).getByRole('button', { name: '展开子项 四号谷地' }).click();
  await expect(page.locator('.price-item-row.child-row', { hasText: '枢纽区' }).locator('.price-item-hint')).toHaveText('子区域包含内容说明 · 子区域备注');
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

test('price list: edited hints appear next to map / task item names inline, while other groups stay hidden', async ({ page }) => {
  await page.goto('/#/price');
  const groupCard = (title: string) =>
    page.locator('.group-card').filter({ has: page.locator('.group-title', { hasText: new RegExp(`^${title}$`) }) });

  // 地图收集：大地图项目 + 子区域
  const mapCard = groupCard('地图收集');
  const sihaoRow = mapCard.locator('.price-item-row', { hasText: '四号谷地' });
  await expect(sihaoRow.locator('.price-item-hint')).toHaveCount(0);
  await sihaoRow.getByRole('button', { name: '编辑提示 四号谷地' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('含全部小地图收集');
  await modal.locator('#hint-secondary').fill('约 40 分钟');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(sihaoRow.locator('.price-item-hint')).toHaveText('含全部小地图收集 · 约 40 分钟');
  // 提示位于名称同一行旁边，而不是单独另一块
  const hintCheck = await sihaoRow.evaluate((row) => {
    const name = row.querySelector('.price-item-name') as HTMLElement;
    const hint = row.querySelector('.price-item-hint') as HTMLElement;
    return {
      inRow: row.contains(hint),
      nextToName: name.nextElementSibling === hint,
      visible: getComputedStyle(hint).display !== 'none',
    };
  });
  expect(hintCheck).toEqual({ inRow: true, nextToName: true, visible: true });

  await sihaoRow.getByRole('button', { name: '展开子项 四号谷地' }).click();
  const childRow = page.locator('.price-item-row.child-row', { hasText: '枢纽区' });
  await childRow.getByRole('button', { name: '编辑提示 枢纽区' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('枢纽区包含内容');
  await modal.locator('#hint-secondary').fill('需解锁传送点');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(childRow.locator('.price-item-hint')).toHaveText('枢纽区包含内容 · 需解锁传送点');

  // 任务：任务类型项目
  const taskCard = groupCard('任务');
  const mainRow = taskCard.locator('.price-item-row', { hasText: '主线任务' });
  await expect(mainRow.locator('.price-item-hint')).toHaveCount(0);
  await mainRow.getByRole('button', { name: '编辑提示 主线任务' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('主线全章节可拆');
  await modal.locator('#hint-secondary').fill('按具体任务合计');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow.locator('.price-item-hint')).toHaveText('主线全章节可拆 · 按具体任务合计');

  // 其他分组（托管）编辑后仍不内联显示
  const hostCard = groupCard('托管');
  const putuoRow = hostCard.locator('.price-item-row', { hasText: '普托' });
  await putuoRow.getByRole('button', { name: '编辑提示 普托' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('托管说明不应内联');
  await modal.locator('#hint-secondary').fill('仅弹窗可见');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(putuoRow.locator('.price-item-hint')).toHaveCount(0);
  await expect(putuoRow).not.toContainText('托管说明不应内联');
  await expect(putuoRow).not.toContainText('仅弹窗可见');

  // 刷新后地图 / 任务提示仍然显示在名称旁边
  await page.reload();
  await expect(groupCard('地图收集').locator('.price-item-row', { hasText: '四号谷地' }).locator('.price-item-hint')).toHaveText('含全部小地图收集 · 约 40 分钟');
  await expect(groupCard('任务').locator('.price-item-row', { hasText: '主线任务' }).locator('.price-item-hint')).toHaveText('主线全章节可拆 · 按具体任务合计');
  await expect(groupCard('托管').locator('.price-item-row', { hasText: '普托' }).locator('.price-item-hint')).toHaveCount(0);

  // 清空提示后名称旁边的提示消失
  const mapRowAfter = groupCard('地图收集').locator('.price-item-row', { hasText: '四号谷地' });
  await mapRowAfter.getByRole('button', { name: '编辑提示 四号谷地' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('');
  await modal.locator('#hint-secondary').fill('');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(mapRowAfter.locator('.price-item-hint')).toHaveCount(0);
});
