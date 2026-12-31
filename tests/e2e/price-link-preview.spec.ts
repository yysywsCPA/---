import { test, expect } from '@playwright/test';

test('price list edit modal: expanded linked target sub-items can be checked directly, even before checking the target', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  const modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  const linkOptions = modal.getByTestId('item-link-options');

  // 未勾选「地图收集 · 四号谷地」（默认未开启“关联时允许选择子项目”）时也能展开查看其子项
  const sgOption = linkOptions.locator('.item-link-option', { hasText: '地图收集 · 四号谷地' });
  await expect(sgOption.locator('.item-link-option-main input[type=checkbox]')).not.toBeChecked();
  await expect(sgOption.locator('.item-link-children')).toHaveCount(0);
  const expandBtn = sgOption.getByRole('button', { name: '展开子项目 四号谷地' });
  await expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
  await expandBtn.click();
  await expect(sgOption.getByRole('button', { name: '收起子项目 四号谷地' })).toHaveAttribute('aria-expanded', 'true');

  const preview = sgOption.locator('.item-link-children');
  await expect(preview).toContainText('子项目预览（共 6 个，勾选子项后将自动关联该项目）');
  await expect(preview.locator('.item-link-child-option')).toHaveCount(6);
  await expect(preview).toContainText('枢纽区');
  const firstChildCheck = preview.locator('.item-link-child-option', { hasText: '枢纽区' }).locator('input[type=checkbox]');
  const secondChildCheck = preview.locator('.item-link-child-option', { hasText: '供能高地' }).locator('input[type=checkbox]');
  await expect(firstChildCheck).toBeEnabled();
  await expect(firstChildCheck).not.toBeChecked();
  // 仅展开查看不会改变关联价格
  await expect(modal.getByTestId('item-link-hint')).toHaveCount(0);

  // 直接勾选子项「枢纽区」：自动勾选关联「四号谷地」，并只包含已勾选的子项（40.00）
  await firstChildCheck.check();
  await expect(sgOption.locator('.item-link-option-main input[type=checkbox]')).toBeChecked();
  await expect(preview).toContainText('选择要包含的子项目（已选 1/6）');
  await expect(firstChildCheck).toBeChecked();
  await expect(secondChildCheck).not.toBeChecked();
  await expect(modal.getByTestId('item-link-hint')).toContainText('四号谷地（已选 1/6 子项）');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥40.00');

  // 继续勾选「供能高地」：已选 2/6，价格 40 + 20 = 60.00
  await secondChildCheck.check();
  await expect(preview).toContainText('已选 2/6');
  await expect(modal.getByTestId('item-link-hint')).toContainText('四号谷地（已选 2/6 子项）');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥60.00');

  // 取消勾选「枢纽区」：已选 1/6，价格 20.00
  await firstChildCheck.uncheck();
  await expect(preview).toContainText('已选 1/6');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥20.00');

  // 取消勾选关联项目后回到预览状态：子项全部未勾选，但仍可再次直接勾选
  await sgOption.locator('.item-link-option-main input[type=checkbox]').uncheck();
  await expect(preview).toContainText('子项目预览（共 6 个，勾选子项后将自动关联该项目）');
  await expect(firstChildCheck).not.toBeChecked();
  await expect(secondChildCheck).not.toBeChecked();
  await expect(modal.getByTestId('item-link-hint')).toHaveCount(0);

  await secondChildCheck.check();
  await expect(sgOption.locator('.item-link-option-main input[type=checkbox]')).toBeChecked();
  await expect(preview).toContainText('已选 1/6');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥20.00');

  // 保存后价目表项目按所选子项计价，并保留选择
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const row = hostCard.locator('.price-item-row', { hasText: '普托' });
  await expect(row.locator('.price-item-price')).toContainText('¥20.00');
});
