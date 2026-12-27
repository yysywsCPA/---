import { test, expect } from '@playwright/test';

test('price list: linked project lists and project sub-items can be sorted by group / price / letters / numeric sequence without changing original order', async ({ page }) => {
  await page.goto('/#/price');

  // prepare distinct prices for order assertions
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  for (const [name, price] of [
    ['普托', '300'],
    ['精托', '50'],
  ] as const) {
    await hostCard.locator('.price-item-row', { hasText: name }).getByRole('button', { name: '编辑项目' }).click();
    const editModal = page.locator('.modal-card');
    await editModal.locator('#item-price').fill(price);
    await editModal.getByRole('button', { name: '保存' }).click();
    await expect(editModal).toBeHidden();
  }
  // allow selecting sub-items on 四号谷地 so the link checklist is visible
  const mapCard = page.locator('.group-card', { hasText: '地图收集' });
  await mapCard.locator('.price-item-row', { hasText: '四号谷地' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.getByRole('switch', { name: '关联时允许选择子项目' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  // add numbered items in other groups
  const activityCard = page.locator('.group-card', { hasText: '常驻活动' });
  await activityCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('10号测试');
  await modal.locator('#item-price').fill('0');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const infraCard = page.locator('.group-card', { hasText: '基建' });
  await infraCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('2号测试');
  await modal.locator('#item-price').fill('0');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  // create 开荒套餐 group with a bundle project and sub-items in a specific manual order
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('排序测试');
  await modal.getByRole('switch', { name: '价格由子项目合计' }).click();
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packRow = packCard.locator('.price-item-row', { hasText: '排序测试' });
  for (const [name, price] of [
    ['10号子项', '50'],
    ['2号子项', '100'],
    ['A子项', '30'],
  ] as const) {
    await packRow.getByRole('button', { name: '添加子项' }).click();
    modal = page.locator('.modal-card');
    await modal.locator('#item-name').fill(name);
    await modal.locator('#item-price').fill(price);
    await modal.getByRole('button', { name: '保存' }).click();
    await expect(modal).toBeHidden();
  }

  // project sub-items: sorting is display-only, original manual order is restored by 原顺序
  await packRow.getByRole('button', { name: '展开子项 排序测试' }).click();
  const sortSelect = page.getByLabel('子项排序 排序测试');
  const ownChildNames = async () =>
    (await packCard.locator('.price-children .price-item-row.child-row .price-item-name').allTextContents()).map((t) => t.trim());
  await expect(sortSelect).toHaveValue('original');
  expect(await ownChildNames()).toEqual(['10号子项', '2号子项', 'A子项']);

  await sortSelect.selectOption('price');
  expect(await ownChildNames()).toEqual(['A子项', '10号子项', '2号子项']);
  await sortSelect.selectOption('numeric');
  expect(await ownChildNames()).toEqual(['2号子项', '10号子项', 'A子项']);
  await sortSelect.selectOption('alpha');
  await expect(sortSelect).toHaveValue('alpha');
  expect((await ownChildNames()).length).toBe(3);
  await sortSelect.selectOption('original');
  expect(await ownChildNames()).toEqual(['10号子项', '2号子项', 'A子项']);
  await expect(packRow.locator('.price-item-price')).toContainText('¥180.00');

  // edit modal: linked project list sorting
  await packRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  const modalSort = modal.getByLabel('关联项目排序');
  await expect(modalSort).toHaveValue('group');
  const optionNames = async () =>
    await modal.locator('.item-link-option .item-link-option-name').allTextContents();
  const optionIndexOf = async (text: string) => (await optionNames()).findIndex((n) => n.includes(text));

  // group order: 托管 -> 地图收集 -> 常驻活动 -> 基建
  expect(await optionIndexOf('托管 · 普托')).toBeLessThan(await optionIndexOf('地图收集 · 四号谷地'));
  expect(await optionIndexOf('地图收集 · 四号谷地')).toBeLessThan(await optionIndexOf('常驻活动 · 10号测试'));
  expect(await optionIndexOf('常驻活动 · 10号测试')).toBeLessThan(await optionIndexOf('基建 · 2号测试'));

  // price order: 精托(50) < 四号谷地(160) < 普托(300) < 武陵(365)
  await modalSort.selectOption('price');
  expect(await optionIndexOf('托管 · 精托')).toBeLessThan(await optionIndexOf('地图收集 · 四号谷地'));
  expect(await optionIndexOf('地图收集 · 四号谷地')).toBeLessThan(await optionIndexOf('托管 · 普托'));
  expect(await optionIndexOf('托管 · 普托')).toBeLessThan(await optionIndexOf('地图收集 · 武陵'));

  // numeric sequence: 2号测试 < 四号谷地(4) < 10号测试
  await modalSort.selectOption('numeric');
  expect(await optionIndexOf('基建 · 2号测试')).toBeLessThan(await optionIndexOf('地图收集 · 四号谷地'));
  expect(await optionIndexOf('地图收集 · 四号谷地')).toBeLessThan(await optionIndexOf('常驻活动 · 10号测试'));

  // letters mode is available and keeps the list intact
  await modalSort.selectOption('alpha');
  await expect(modalSort).toHaveValue('alpha');
  expect((await optionNames()).length).toBeGreaterThan(5);

  // sub-items of a linked target are sorted by the same mode; 按分组 keeps their original order
  await modalSort.selectOption('group');
  const sgOption = modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '地图收集 · 四号谷地' });
  await sgOption.locator('.item-link-option-main input[type=checkbox]').check();
  const childNames = async () =>
    (await sgOption.locator('.item-link-children .item-link-child-name').allTextContents()).map((t) => t.trim());
  const originalChildren = ['枢纽区', '供能高地', '阿伯莉采石场', '谷地通道', '源石研究园', '矿脉园区'];
  expect(await childNames()).toEqual(originalChildren);

  await modalSort.selectOption('price');
  expect(await childNames()).toEqual(['供能高地', '谷地通道', '源石研究园', '阿伯莉采石场', '矿脉园区', '枢纽区']);

  await modalSort.selectOption('group');
  expect(await childNames()).toEqual(originalChildren);

  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();
});
