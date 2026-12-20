import { test, expect, type Page } from '@playwright/test';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function addFreeItem(page: Page) {
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  await picker.locator('.picker-item', { hasText: '基建毕业蓝图' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
}

test('PC orders: customer account and password can be entered, viewed (masked by default) and copied in order detail', async ({ page }) => {
  await page.goto('/#/orders/new');
  await expect(page.locator('#order-customer')).toBeVisible();
  await expect(page.locator('#order-account')).toBeVisible();
  await expect(page.locator('#order-password')).toBeVisible();
  await page.locator('#order-customer').fill('账号客户');
  await page.locator('#order-account').fill('player_01');
  await page.locator('#order-password').fill('secret123');
  await addFreeItem(page);
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.page-title')).toHaveText('账号客户');

  // 详情页展示客户账号信息：账号明文、密码默认隐藏
  const cred = page.locator('[data-testid="order-credentials"]');
  await expect(cred).toBeVisible();
  await expect(cred).toContainText('客户账号信息');
  await expect(cred.locator('[data-testid="order-account-value"]')).toHaveText('player_01');
  const pwValue = cred.locator('[data-testid="order-password-value"]');
  await expect(pwValue).toHaveText(/^•+$/);
  await expect(cred).not.toContainText('secret123');

  // 显示 / 隐藏密码
  await cred.getByRole('button', { name: '显示密码' }).click();
  await expect(pwValue).toHaveText('secret123');
  await cred.getByRole('button', { name: '隐藏密码' }).click();
  await expect(pwValue).toHaveText(/^•+$/);
  await expect(cred).not.toContainText('secret123');

  // 复制账号 / 密码到剪贴板
  await cred.getByRole('button', { name: '复制账号' }).click();
  await expect(page.locator('.toast').filter({ hasText: '账号已复制到剪贴板' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('player_01');
  await cred.getByRole('button', { name: '复制密码' }).click();
  await expect(page.locator('.toast').filter({ hasText: '密码已复制到剪贴板' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('secret123');

  // 刷新后账号密码仍在，密码默认重新隐藏
  await page.reload();
  const credAfter = page.locator('[data-testid="order-credentials"]');
  await expect(credAfter.locator('[data-testid="order-account-value"]')).toHaveText('player_01');
  await expect(credAfter).not.toContainText('secret123');
  await credAfter.getByRole('button', { name: '显示密码' }).click();
  await expect(credAfter.locator('[data-testid="order-password-value"]')).toHaveText('secret123');

  // 编辑订单：账号密码回显并可修改
  await page.getByRole('button', { name: '编辑' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('编辑订单');
  await expect(page.locator('#order-account')).toHaveValue('player_01');
  await expect(page.locator('#order-password')).toHaveValue('secret123');
  await page.locator('#order-account').fill('player_02');
  await page.locator('#order-password').fill('newpass456');
  await page.locator('.order-form').getByRole('button', { name: '保存修改' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  const credUpdated = page.locator('[data-testid="order-credentials"]');
  await expect(credUpdated.locator('[data-testid="order-account-value"]')).toHaveText('player_02');
  await expect(credUpdated).not.toContainText('newpass456');
  await credUpdated.getByRole('button', { name: '显示密码' }).click();
  await expect(credUpdated.locator('[data-testid="order-password-value"]')).toHaveText('newpass456');

  // 标记订单完成：确认弹窗说明会自动清除账号密码，完成后详情中不再保留凭据
  await page.getByRole('button', { name: '标记完成' }).click();
  const confirm = page.locator('.confirm-card');
  await expect(confirm).toContainText('自动清除已保存的客户账号与密码');
  await confirm.getByRole('button', { name: '标记完成' }).click();
  await expect(confirm).toBeHidden();
  await expect(page.locator('.toast').filter({ hasText: '订单已标记完成，账号密码已自动清除' }).last()).toBeVisible();
  const credDone = page.locator('[data-testid="order-credentials"]');
  await expect(credDone.locator('[data-testid="order-account-value"]')).toHaveText('未填写');
  await expect(credDone.locator('[data-testid="order-password-value"]')).toHaveText('未填写');
  await expect(credDone).not.toContainText('newpass456');
  await expect(credDone).toContainText('订单标记完成后会自动清除');
  await page.reload();
  await expect(page.locator('[data-testid="order-account-value"]')).toHaveText('未填写');
  await expect(page.locator('[data-testid="order-password-value"]')).toHaveText('未填写');
  // 编辑页中账号密码字段也已清空
  await page.getByRole('button', { name: '编辑' }).click();
  await expect(page.locator('#order-account')).toHaveValue('');
  await expect(page.locator('#order-password')).toHaveValue('');
});
