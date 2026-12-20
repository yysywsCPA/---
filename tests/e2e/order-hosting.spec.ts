import { test, expect, type Page } from '@playwright/test';

const pad = (n: number) => String(n).padStart(2, '0');

function dateInputValue(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dateTimeInputValue(d: Date): string {
  return `${dateInputValue(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateTime(d: Date): string {
  return `${dateInputValue(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, d.getHours(), d.getMinutes(), 0, 0);
}

async function addPickerItem(page: Page, name: string) {
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  await picker.locator('.picker-item', { hasText: name }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
}

test('PC hosting orders: days setting auto-calculates start / end (editable), detail progress and daily home reminder', async ({ page }) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  // 1) 非托管订单：不出现托管设置，详情页无托管进度
  await page.goto('/#/orders/new');
  await expect(page.locator('#order-customer')).toBeVisible();
  await page.locator('#order-customer').fill('普通客户B');
  await addPickerItem(page, '基建毕业蓝图');
  await expect(page.locator('[data-testid="hosting-card"]')).toHaveCount(0);
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.page-title')).toHaveText('普通客户B');
  await expect(page.locator('[data-testid="hosting-progress"]')).toHaveCount(0);
  await page.goto('/#/home');
  await expect(page.locator('[data-testid="home-hosting-reminders"]')).toHaveCount(0);

  // 2) 新建托管订单：出现托管设置，默认开始=今天、结束=今天+30 天
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('新建订单');
  await page.locator('#order-customer').fill('托管客户A');
  await addPickerItem(page, '普托');
  const hostingCard = page.locator('[data-testid="hosting-card"]');
  await expect(hostingCard).toBeVisible();
  await expect(page.locator('#order-hosting-days')).toHaveValue('30');
  await expect(page.locator('#order-hosting-start')).toHaveValue(dateTimeInputValue(today));
  await expect(page.locator('#order-hosting-end')).toHaveValue(dateTimeInputValue(addDays(today, 30)));

  // 修改托管天数 → 结束时间自动按开始时间 + 天数计算
  await page.locator('#order-hosting-days').fill('10');
  await expect(page.locator('#order-hosting-end')).toHaveValue(dateTimeInputValue(addDays(today, 10)));

  // 修改开始时间 → 结束时间随之自动重算
  const futureStart = addDays(today, 1);
  await page.locator('#order-hosting-start').fill(dateTimeInputValue(futureStart));
  await expect(page.locator('#order-hosting-end')).toHaveValue(dateTimeInputValue(addDays(futureStart, 10)));

  // 也可以自行编辑结束时间（自定义结束时间优先保留）
  const customEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 15, 12, 0, 0, 0);
  await page.locator('#order-hosting-end').fill(dateTimeInputValue(customEnd));
  await expect(page.locator('#order-hosting-end')).toHaveValue(dateTimeInputValue(customEnd));

  // 再把开始时间改回今天（不覆盖已手动修改的结束时间）
  await page.locator('#order-hosting-start').fill(dateTimeInputValue(today));
  await page.locator('#order-hosting-end').fill(dateTimeInputValue(customEnd));
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.page-title')).toHaveText('托管客户A');

  // 3) 详情页展示托管进度：第 1 / 10 天、剩余 9 天、开始与结束时间
  const progressCard = page.locator('[data-testid="hosting-progress"]');
  await expect(progressCard).toBeVisible();
  await expect(progressCard.locator('[data-testid="hosting-day"]')).toHaveText('第 1 / 10 天');
  await expect(progressCard).toContainText('剩余 9 天');
  await expect(progressCard.locator('[data-testid="hosting-start"]')).toHaveText(formatDateTime(today));
  await expect(progressCard.locator('[data-testid="hosting-end"]')).toHaveText(formatDateTime(customEnd));
  await expect(progressCard.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '10');

  // 4) 首页每日提醒区展示今天进行中的托管订单
  await page.goto('/#/home');
  const reminders = page.locator('[data-testid="home-hosting-reminders"]');
  await expect(reminders).toBeVisible();
  await expect(reminders).toContainText('今日托管提醒');
  await expect(reminders).toContainText('托管客户A');
  await expect(reminders).toContainText('第 1 / 10 天');
  await expect(reminders).toContainText('剩余 9 天');
  await expect(reminders).not.toContainText('普通客户B');

  // 5) 编辑订单：托管天数与自定义起止时间回显；把开始时间改到将来 → 详情显示未开始，首页提醒不再显示
  await reminders.getByRole('button', { name: /托管客户A/ }).click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await page.getByRole('button', { name: '编辑' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('编辑订单');
  await expect(page.locator('#order-hosting-days')).toHaveValue('10');
  await expect(page.locator('#order-hosting-end')).toHaveValue(dateTimeInputValue(customEnd));
  await page.locator('#order-hosting-start').fill(dateTimeInputValue(addDays(today, 2)));
  await page.locator('.order-form').getByRole('button', { name: '保存修改' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  const progressAfter = page.locator('[data-testid="hosting-progress"]');
  await expect(progressAfter).toContainText('未开始');
  await expect(progressAfter.locator('[data-testid="hosting-day"]')).toHaveText('第 0 / 10 天');
  await page.goto('/#/home');
  await expect(page.locator('[data-testid="home-hosting-reminders"]')).toHaveCount(0);
});
