import { test, expect } from '@playwright/test';

test('price list edit modal: linked project list can be searched by project name, group name or sub-item name', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  const modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  const linkOptions = modal.getByTestId('item-link-options');
  const search = modal.getByLabel('搜索关联项目');
  await expect(search).toBeVisible();

  const optionCount = async () => await linkOptions.locator('.item-link-option').count();
  const allCount = await optionCount();
  expect(allCount).toBeGreaterThan(3);

  // 1) 按项目名称搜索
  await search.fill('武陵');
  await expect(linkOptions.locator('.item-link-option')).toHaveCount(1);
  await expect(linkOptions.locator('.item-link-option')).toContainText('地图收集 · 武陵');
  await expect(modal.getByTestId('item-link-search-count')).toHaveText('1 个匹配');

  // 2) 按子项名称搜索：自动展开命中子项所在的项目，快速定位
  await search.fill('枢纽区');
  await expect(linkOptions.locator('.item-link-option')).toHaveCount(1);
  const sgOption = linkOptions.locator('.item-link-option', { hasText: '地图收集 · 四号谷地' });
  await expect(sgOption).toBeVisible();
  const preview = sgOption.locator('.item-link-children');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('枢纽区');

  // 3) 按分组名称搜索
  await search.fill('地图收集');
  await expect(linkOptions.locator('.item-link-option')).toHaveCount(2);
  await expect(linkOptions).toContainText('四号谷地');
  await expect(linkOptions).toContainText('武陵');
  await expect(modal.getByTestId('item-link-search-count')).toHaveText('2 个匹配');

  // 4) 搜索无结果时给出提示
  await search.fill('不存在的项目xyz');
  await expect(linkOptions.locator('.item-link-option')).toHaveCount(0);
  await expect(linkOptions).toContainText('没有匹配「不存在的项目xyz」的关联项目');

  // 5) 清空搜索后恢复完整列表；搜索期间已勾选的项目保持不变
  await search.fill('');
  await expect(linkOptions.locator('.item-link-option')).toHaveCount(allCount);
  await expect(modal.getByTestId('item-link-search-count')).toHaveCount(0);
  await search.fill('武陵');
  await linkOptions.locator('.item-link-option', { hasText: '地图收集 · 武陵' }).locator('.item-link-option-main input[type=checkbox]').check();
  await expect(modal.getByTestId('item-link-hint')).toContainText('武陵');
  await search.fill('四号谷地');
  await expect(modal.getByTestId('item-link-hint')).toContainText('武陵');
  await search.fill('');
  await expect(linkOptions.locator('.item-link-option', { hasText: '地图收集 · 武陵' }).locator('.item-link-option-main input[type=checkbox]')).toBeChecked();

  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();
});
