import { expect, type Page } from '@playwright/test';

export async function gotoPage(page: Page, hash: string): Promise<void> {
  await page.goto(`/#${hash}`);
}

export async function navTo(page: Page, label: string): Promise<void> {
  await page.locator('.nav-item', { hasText: label }).click();
}

export async function addManualMessage(
  page: Page,
  opts: { title?: string; content?: string; platformLabel?: string; pinned?: boolean },
): Promise<void> {
  await page.locator('.topbar').getByRole('button', { name: '手动录入消息' }).click();
  const modal = page.locator('.modal-card');
  await expect(modal).toBeVisible();
  if (opts.platformLabel) {
    await modal.locator('#msg-platform').selectOption({ label: opts.platformLabel });
  }
  if (opts.title !== undefined) await modal.locator('#msg-title').fill(opts.title);
  if (opts.content !== undefined) await modal.locator('#msg-content').fill(opts.content);
  if (opts.pinned) await modal.getByRole('switch', { name: '置顶消息' }).click();
  await modal.getByRole('button', { name: '保存消息' }).click();
  await expect(modal).toBeHidden();
}

export async function confirmDialogAction(page: Page, buttonName: string): Promise<void> {
  const dialog = page.locator('.confirm-card');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: buttonName }).click();
  await expect(dialog).toBeHidden();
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
