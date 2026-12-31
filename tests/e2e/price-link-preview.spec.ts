import { test, expect } from '@playwright/test';

test('price list edit modal: linked target sub-items can be expanded and previewed without checking the target first', async ({ page }) => {
  await page.goto('/#/price');
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  const modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  const linkOptions = modal.getByTestId('item-link-options');

  // 未勾选「地图收集 · 四号谷地」时也能点开查看其子项
  const sgOption = linkOptions.locator('.item-link-option', { hasText: '地图收集 · 四号谷地' });
  await expect(sgOption.locator('.item-link-option-main input[type=checkbox]')).not.toBeChecked();
  await expect(sgOption.locator('.item-link-children')).toHaveCount(0);
  const expandBtn = sgOption.getByRole('button', { name: '展开子项目 四号谷地' });
  await expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
  await expandBtn.click();
  await expect(sgOption.getByRole('button', { name: '收起子项目 四号谷地' })).toHaveAttribute('aria-expanded', 'true');

  const preview = sgOption.locator('.item-link-children');
  await expect(preview).toContainText('子项目预览（共 6 个，勾选左侧复选框后可选择要包含的子项目）');
  await expect(preview.locator('.item-link-child-option')).toHaveCount(6);
  await expect(preview).toContainText('枢纽区');
  const firstChildCheck = preview.locator('.item-link-child-option', { hasText: '枢纽区' }).locator('input[type=checkbox]');
  await expect(firstChildCheck).toBeDisabled();
  await expect(firstChildCheck).not.toBeChecked();
  // 仅预览不会改变关联价格
  await expect(modal.getByTestId('item-link-hint')).toHaveCount(0);

  // 预览状态下勾选该项目：显示包含全部子项（未开启“关联时允许选择子项目”时为只读全选）
  await sgOption.locator('.item-link-option-main input[type=checkbox]').check();
  await expect(preview).toContainText('包含全部启用子项目（共 6 个）');
  await expect(firstChildCheck).toBeDisabled();
  await expect(firstChildCheck).toBeChecked();
  await expect(modal.getByTestId('item-link-hint')).toContainText('四号谷地');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥160.00');

  // 收起后仍可再次展开查看；取消勾选项目后回到只读预览
  await sgOption.getByRole('button', { name: '收起子项目 四号谷地' }).click();
  await expect(sgOption.locator('.item-link-children')).toHaveCount(0);
  await sgOption.getByRole('button', { name: '展开子项目 四号谷地' }).click();
  await expect(sgOption.locator('.item-link-children')).toContainText('包含全部启用子项目（共 6 个）');
  await sgOption.locator('.item-link-option-main input[type=checkbox]').uncheck();
  await expect(preview).toContainText('子项目预览（共 6 个，勾选左侧复选框后可选择要包含的子项目）');
  await expect(firstChildCheck).toBeDisabled();
  await expect(firstChildCheck).not.toBeChecked();
  await expect(modal.getByTestId('item-link-hint')).toHaveCount(0);

  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();
});
