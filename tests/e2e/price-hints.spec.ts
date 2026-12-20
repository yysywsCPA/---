import { test, expect } from '@playwright/test';

async function saveHint(page: import('@playwright/test').Page, buttonName: string, primary: string, secondary: string, hasSecondary = true) {
  await page.getByRole('button', { name: buttonName }).click();
  const modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  await modal.locator('#hint-primary').fill(primary);
  if (hasSecondary) await modal.locator('#hint-secondary').fill(secondary);
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('.toast').filter({ hasText: '价目提示已更新' }).last()).toBeVisible();
}

test('price list: item and sub-item content descriptions are shown under the names like game / group hints', async ({ page }) => {
  await page.goto('/#/price');
  // 游戏 / 分组提示保持显示在标题下方
  const gameHead = page.locator('.price-game-head');
  await expect(gameHead.locator('.page-desc')).toContainText('《明日方舟：终末地》代肝价目');
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await expect(hostCard.locator('.group-note')).toContainText('按月计价，包含内容说明待按报价图片补充');
  // 种子项目没有说明文字，因此初始不显示项目说明
  await expect(page.locator('.price-item-desc')).toHaveCount(0);
  // 编辑提示按钮仍保留
  const putuoRow = hostCard.locator('.price-item-row', { hasText: '普托' });
  await expect(putuoRow.getByRole('button', { name: '编辑提示 普托' })).toBeVisible();

  // 给普通分组里的项目填写包含内容说明 + 备注 → 显示在名称下方
  await putuoRow.getByRole('button', { name: '编辑提示 普托' }).click();
  let modal = page.locator('.modal-card');
  await expect(modal.locator('.modal-title')).toHaveText('编辑项目提示 · 普托');
  await expect(modal.locator('#hint-primary')).toHaveValue('');
  await expect(modal.locator('#hint-secondary')).toHaveValue('');
  await expect(modal.locator('#hint-primary').locator('..').or(modal)).toBeTruthy();
  await modal.locator('#hint-primary').fill('日常+物资调度+信用商店+帝江号收菜');
  await modal.locator('#hint-secondary').fill('按月计价；可指定角色养成');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  const desc = putuoRow.locator('.price-item-desc');
  await expect(desc).toBeVisible();
  await expect(desc).toHaveText('日常+物资调度+信用商店+帝江号收菜 · 按月计价；可指定角色养成');
  // 说明位于项目名称的下方（在 .price-item-main 内、名称所在行之后），而不是名称旁边
  const layout = await putuoRow.evaluate((row) => {
    const main = row.querySelector('.price-item-main') as HTMLElement;
    const nameRow = main.querySelector('.row') as HTMLElement;
    const d = main.querySelector('.price-item-desc') as HTMLElement;
    const name = row.querySelector('.price-item-name') as HTMLElement;
    const nameRect = name.getBoundingClientRect();
    const descRect = d.getBoundingClientRect();
    return {
      insideMain: main.contains(d),
      afterNameRow: nameRow.nextElementSibling === d,
      isNextToName: name.nextElementSibling === d,
      belowName: descRect.top >= nameRect.bottom - 1,
    };
  });
  expect(layout).toEqual({ insideMain: true, afterNameRow: true, isNextToName: false, belowName: true });

  // 子项目同样显示在名称下方（地图收集 → 四号谷地 → 枢纽区）
  const mapCard = page.locator('.group-card', { hasText: '地图收集' });
  await mapCard.locator('.price-item-row', { hasText: '四号谷地' }).getByRole('button', { name: '展开子项 四号谷地' }).click();
  const childRow = page.locator('.price-item-row.child-row', { hasText: '枢纽区' });
  await expect(childRow).toBeVisible();
  await saveHint(page, '编辑提示 枢纽区', '子区域包含内容说明', '子区域备注');
  const childDesc = childRow.locator('.price-item-desc');
  await expect(childDesc).toHaveText('子区域包含内容说明 · 子区域备注');
  const childBelow = await childRow.evaluate((row) => {
    const name = row.querySelector('.price-item-name') as HTMLElement;
    const d = row.querySelector('.price-item-desc') as HTMLElement;
    return d.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - 1 && row.querySelector('.price-item-main')!.contains(d);
  });
  expect(childBelow).toBe(true);

  // 刷新后说明仍显示在名称下方
  await page.reload();
  await expect(page.locator('.group-card', { hasText: '托管' }).locator('.price-item-row', { hasText: '普托' }).locator('.price-item-desc')).toHaveText(
    '日常+物资调度+信用商店+帝江号收菜 · 按月计价；可指定角色养成',
  );
  await page.locator('.group-card', { hasText: '地图收集' }).locator('.price-item-row', { hasText: '四号谷地' }).getByRole('button', { name: '展开子项 四号谷地' }).click();
  await expect(page.locator('.price-item-row.child-row', { hasText: '枢纽区' }).locator('.price-item-desc')).toHaveText('子区域包含内容说明 · 子区域备注');

  // 重新打开编辑框回显说明；清空后名称下方的说明消失
  await page.getByRole('button', { name: '编辑提示 普托' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#hint-primary')).toHaveValue('日常+物资调度+信用商店+帝江号收菜');
  await expect(modal.locator('#hint-secondary')).toHaveValue('按月计价；可指定角色养成');
  await modal.locator('#hint-primary').fill('');
  await modal.locator('#hint-secondary').fill('');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(putuoRow.locator('.price-item-desc')).toHaveCount(0);

  // 数据已持久化
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('gongzuo-shenghuo-app:v1') || '{}'));
  expect(stored.data.items.find((i: { name: string }) => i.name === '普托')).toMatchObject({ description: '', note: '' });
  expect(stored.data.items.find((i: { name: string }) => i.name === '枢纽区')).toMatchObject({
    description: '子区域包含内容说明',
    note: '子区域备注',
  });
});

test('price list: descriptions for map / task projects and sub-items also render under the names, and group hints stay under group titles', async ({ page }) => {
  await page.goto('/#/price');
  const groupCard = (title: string) =>
    page.locator('.group-card').filter({ has: page.locator('.group-title', { hasText: new RegExp(`^${title}$`) }) });

  // 地图大区（组合项）
  const mapCard = groupCard('地图收集');
  const sihaoRow = mapCard.locator('.price-item-row', { hasText: '四号谷地' });
  await saveHint(page, '编辑提示 四号谷地', '包含全部小地图收集', '约 40 分钟');
  await expect(sihaoRow.locator('.price-item-desc')).toHaveText('包含全部小地图收集 · 约 40 分钟');
  const structure = await sihaoRow.evaluate((row) => {
    const name = row.querySelector('.price-item-name') as HTMLElement;
    const d = row.querySelector('.price-item-desc') as HTMLElement;
    const nameRow = name.closest('.row') as HTMLElement;
    return { nextToName: name.nextElementSibling === d, underNameRow: nameRow.nextElementSibling === d, topBelow: d.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - 1 };
  });
  expect(structure).toEqual({ nextToName: false, underNameRow: true, topBelow: true });

  // 任务组合项
  const taskCard = groupCard('任务');
  const mainRow = taskCard.locator('.price-item-row', { hasText: '主线任务' });
  await saveHint(page, '编辑提示 主线任务', '主线全章节可打', '按具体任务合计');
  await expect(mainRow.locator('.price-item-desc')).toHaveText('主线全章节可打 · 按具体任务合计');

  // 普通分组项目同样显示（不再限于地图 / 任务分组）
  const hostCard = groupCard('托管');
  const putuoRow = hostCard.locator('.price-item-row', { hasText: '普托' });
  await saveHint(page, '编辑提示 普托', '托管包含内容说明', '仅展示在名称下方');
  await expect(putuoRow.locator('.price-item-desc')).toHaveText('托管包含内容说明 · 仅展示在名称下方');

  // 分组提示仍显示在分组标题下方（与项目说明互不影响）
  await expect(groupCard('托管').locator('.group-note')).toContainText('按月计价');
  await saveHint(page, '编辑分组提示 地图收集', '按月计价；包含内容与加急规则见各项目', '', false);
  await expect(groupCard('地图收集').locator('.group-note')).toHaveText('按月计价；包含内容与加急规则见各项目');

  // 刷新后全部保留
  await page.reload();
  await expect(page.locator('.group-card', { hasText: '地图收集' }).locator('.price-item-row', { hasText: '四号谷地' }).locator('.price-item-desc')).toHaveText('包含全部小地图收集 · 约 40 分钟');
  await expect(page.locator('.group-card', { hasText: '任务' }).locator('.price-item-row', { hasText: '主线任务' }).locator('.price-item-desc')).toHaveText('主线全章节可打 · 按具体任务合计');
  await expect(page.locator('.group-card', { hasText: '托管' }).locator('.price-item-row', { hasText: '普托' }).locator('.price-item-desc')).toHaveText('托管包含内容说明 · 仅展示在名称下方');
  await expect(page.locator('.group-card', { hasText: '地图收集' }).locator('.group-note')).toHaveText('按月计价；包含内容与加急规则见各项目');

  // 清空提示后名称下方说明消失
  const mapRowAfter = page.locator('.group-card', { hasText: '地图收集' }).locator('.price-item-row', { hasText: '四号谷地' });
  await mapRowAfter.getByRole('button', { name: '编辑提示 四号谷地' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#hint-primary').fill('');
  await modal.locator('#hint-secondary').fill('');
  await modal.getByRole('button', { name: '保存提示' }).click();
  await expect(modal).toBeHidden();
  await expect(mapRowAfter.locator('.price-item-desc')).toHaveCount(0);
});
