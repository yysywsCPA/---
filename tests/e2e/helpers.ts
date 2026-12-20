import { expect, type Page } from '@playwright/test';

export async function gotoPage(page: Page, hash: string): Promise<void> {
  await page.goto(`/#${hash}`);
}

export async function navTo(page: Page, label: string): Promise<void> {
  await page.locator('.nav-item', { hasText: label }).click();
}

export async function confirmDialogAction(page: Page, buttonName: string): Promise<void> {
  const dialog = page.locator('.confirm-card');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: buttonName }).click();
  await expect(dialog).toBeHidden();
}

/** 通过顶部标题编辑功能写入一条业务数据（用于持久化 / 日志 / 同步场景）。 */
export async function setAppTitle(page: Page, title: string): Promise<void> {
  await page.getByTestId('app-title-button').click();
  await page.getByTestId('app-title-input').fill(title);
  await page.getByRole('button', { name: '保存项目标题' }).click();
  await expect(page.locator('.brand-name-text')).toHaveText(title);
}

/** Creates a minimal pending order with a single free item and lands on its detail page. */
export async function createFreeOrder(page: Page, customerName: string): Promise<void> {
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('新建订单');
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill(customerName);
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  await picker.locator('.picker-item', { hasText: '基建毕业蓝图' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator('.order-item-row')).toHaveCount(1);
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.page-title')).toHaveText(customerName);
}
