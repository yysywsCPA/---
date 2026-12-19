import { test, expect } from '@playwright/test';
import { confirmDialogAction, navTo } from './helpers';

async function setPutuoPrice(page: import('@playwright/test').Page, price: string) {
  await page.goto('/#/price');
  const row = page.locator('.price-item-row', { hasText: '普托' });
  await row.getByRole('button', { name: '编辑项目' }).click();
  const modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill(price);
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
}

async function todayKey(page: import('@playwright/test').Page): Promise<string> {
  return page.evaluate(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
}

async function createOrderWithPutuo(page: import('@playwright/test').Page, customer: string, actualPrice?: string) {
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('新建订单');
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill(customer);
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await picker.locator('.picker-item', { hasText: '普托' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  if (actualPrice) {
    await page.getByLabel('普托 实际单价').fill(actualPrice);
    await page.getByLabel('普托 实际单价').press('Tab');
  }
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.page-title')).toHaveText(customer);
}

test('home daily revenue: chart, today/7/30 day metrics, range switch, and updates when orders complete or reopen', async ({ page }) => {
  await setPutuoPrice(page, '50');
  await navTo(page, '首页');
  const revenue = page.getByTestId('home-revenue');
  await expect(revenue).toBeVisible();
  await expect(revenue).toContainText('每日收入');
  await expect(page.getByTestId('revenue-today')).toHaveText('¥0.00');
  await expect(page.getByTestId('revenue-last7')).toHaveText('¥0.00');
  await expect(page.getByTestId('revenue-last30')).toHaveText('¥0.00');
  await expect(revenue).toContainText('暂无收入数据');
  const key = await todayKey(page);

  // pending order is not counted as revenue
  await createOrderWithPutuo(page, '收入客户A');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥50.00');
  await navTo(page, '首页');
  await expect(page.getByTestId('revenue-today')).toHaveText('¥0.00');
  await expect(revenue).toContainText('暂无收入数据');

  // completing it recognises revenue on today's date
  await navTo(page, '代肝订单');
  await page.locator('.order-row', { hasText: '收入客户A' }).getByRole('button', { name: '标记完成' }).click();
  await confirmDialogAction(page, '标记完成');
  await navTo(page, '首页');
  await expect(page.getByTestId('revenue-today')).toHaveText('¥50.00');
  await expect(page.getByTestId('revenue-last7')).toHaveText('¥50.00');
  await expect(page.getByTestId('revenue-last30')).toHaveText('¥50.00');
  await expect(page.getByTestId('revenue-range-total')).toHaveText('¥50.00');
  await expect(revenue.locator('.revenue-bar-col')).toHaveCount(7);
  await expect(page.getByTestId(`revenue-bar-${key}`)).toContainText('¥50.00');
  await expect(page.getByTestId(`revenue-bar-${key}`)).toHaveClass(/has-revenue/);
  await expect(page.getByTestId(`revenue-bar-${key}`)).toHaveAttribute('title', new RegExp(`¥50\\.00（1 单）`));
  await expect(revenue.locator('.revenue-chart')).toHaveAttribute('aria-label', /近7天每日收入.*¥50\.00/);

  // second order with manually changed actual price 30 -> today total 80
  await createOrderWithPutuo(page, '收入客户B', '30');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥30.00');
  await page.locator('.page-head').getByRole('button', { name: '标记完成' }).click();
  await confirmDialogAction(page, '标记完成');
  await navTo(page, '首页');
  await expect(page.getByTestId('revenue-today')).toHaveText('¥80.00');
  await expect(page.getByTestId('revenue-last7')).toHaveText('¥80.00');
  await expect(page.getByTestId('revenue-last30')).toHaveText('¥80.00');
  await expect(page.getByTestId(`revenue-bar-${key}`)).toContainText('¥80.00');
  await expect(page.getByTestId(`revenue-bar-${key}`)).toHaveAttribute('title', new RegExp(`¥80\\.00（2 单）`));

  // switch range to 30 days: 30 columns, today still shows value, total unchanged
  await page.getByRole('group', { name: '收入统计时间范围' }).getByRole('button', { name: '近30天' }).click();
  await expect(revenue.locator('.revenue-bar-col')).toHaveCount(30);
  await expect(page.getByTestId('revenue-range-total')).toHaveText('¥80.00');
  await expect(page.getByTestId('revenue-bar-' + key)).toContainText('¥80.00');
  await page.getByRole('group', { name: '收入统计时间范围' }).getByRole('button', { name: '近14天' }).click();
  await expect(revenue.locator('.revenue-bar-col')).toHaveCount(14);
  await page.getByRole('group', { name: '收入统计时间范围' }).getByRole('button', { name: '近7天' }).click();
  await expect(revenue.locator('.revenue-bar-col')).toHaveCount(7);

  // reopening order B removes its ¥30 from revenue
  await navTo(page, '代肝订单');
  await page.locator('.order-row', { hasText: '收入客户B' }).getByRole('button', { name: '改回待完成' }).click();
  await confirmDialogAction(page, '改回待完成');
  await navTo(page, '首页');
  await expect(page.getByTestId('revenue-today')).toHaveText('¥50.00');
  await expect(page.getByTestId('revenue-last7')).toHaveText('¥50.00');
  await expect(page.getByTestId(`revenue-bar-${key}`)).toContainText('¥50.00');
  await expect(page.getByTestId(`revenue-bar-${key}`)).toHaveAttribute('title', new RegExp(`¥50\\.00（1 单）`));

  // persisted after reload
  await page.reload();
  await expect(page.getByTestId('revenue-today')).toHaveText('¥50.00');
  await expect(page.getByTestId(`revenue-bar-${key}`)).toContainText('¥50.00');

  // deleting the last completed order returns to the empty revenue state
  await navTo(page, '代肝订单');
  await page.locator('.order-row', { hasText: '收入客户A' }).getByRole('button', { name: '删除订单 收入客户A' }).click();
  await confirmDialogAction(page, '确认删除');
  await navTo(page, '首页');
  await expect(page.getByTestId('revenue-today')).toHaveText('¥0.00');
  await expect(revenue).toContainText('暂无收入数据');
});
