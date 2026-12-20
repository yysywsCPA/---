import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { buildBackup, parseBackupObject } from '@/domain/backup';
import { orderSchema } from '@/data/schema';
import { makeItem, makeOrder } from '../factories';

function reset() {
  localStorage.clear();
  useAppStore.setState({ initialized: false, loadIssue: null });
  useAppStore.getState().init();
}

describe('order customer credentials (账号 / 密码)', () => {
  beforeEach(reset);

  it('stores account and password when creating / updating an order and keeps them in backups', () => {
    const store = () => useAppStore.getState();
    const game = store().games.find((g) => g.name === '终末地')!;
    const input = {
      customerName: '账号客户',
      orderedAt: new Date().toISOString(),
      gameId: game.id,
      items: [makeItem({ priceItemId: null, groupName: '任务', name: '主线任务' })],
      rushFee: 0,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
      account: '  player_01  ',
      password: 'secret 123',
    };
    const res = store().createOrder(input);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    let order = store().orders.find((o) => o.id === res.id)!;
    expect(order.account).toBe('player_01');
    expect(order.password).toBe('secret 123');

    // 编辑订单时更新账号密码
    const upd = store().updateOrder(order.id, { ...input, account: 'player_02', password: 'newpass' });
    expect(upd.ok).toBe(true);
    order = store().orders.find((o) => o.id === res.id)!;
    expect(order.account).toBe('player_02');
    expect(order.password).toBe('newpass');

    // 持久化到本地存储
    useAppStore.setState({ initialized: false });
    store().init();
    const reloaded = store().orders.find((o) => o.id === res.id)!;
    expect(reloaded).toMatchObject({ account: 'player_02', password: 'newpass' });

    // 随备份导出 / 导入
    const parsed = parseBackupObject(buildBackup(store()));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.orders.find((o) => o.id === res.id)).toMatchObject({ account: 'player_02', password: 'newpass' });
    }
  });

  it('defaults missing account / password to empty strings for legacy orders and orders without credentials', () => {
    const legacy = makeOrder();
    delete (legacy as { account?: unknown }).account;
    delete (legacy as { password?: unknown }).password;
    const parsed = orderSchema.parse(legacy);
    expect(parsed.account).toBe('');
    expect(parsed.password).toBe('');

    const store = () => useAppStore.getState();
    const game = store().games.find((g) => g.name === '终末地')!;
    const res = store().createOrder({
      customerName: '无账号订单',
      orderedAt: new Date().toISOString(),
      gameId: game.id,
      items: [makeItem({ priceItemId: null, groupName: '任务', name: '主线任务' })],
      rushFee: 0,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const order = store().orders.find((o) => o.id === res.id)!;
      expect(order.account).toBe('');
      expect(order.password).toBe('');
    }
  });

  it('clears saved account and password automatically when an order is completed', () => {
    const store = () => useAppStore.getState();
    const game = store().games.find((g) => g.name === '终末地')!;
    const res = store().createOrder({
      customerName: '完成后清除',
      orderedAt: new Date().toISOString(),
      gameId: game.id,
      items: [makeItem({ priceItemId: null, groupName: '任务', name: '主线任务' })],
      rushFee: 0,
      discount: 0,
      total: 0,
      totalOverridden: false,
      note: '',
      account: 'player_clear',
      password: 'secret_clear',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(store().orders.find((o) => o.id === res.id)).toMatchObject({ account: 'player_clear', password: 'secret_clear' });

    store().completeOrder(res.id);
    const done = store().orders.find((o) => o.id === res.id)!;
    expect(done.status).toBe('done');
    expect(done.completedAt).toBeTruthy();
    expect(done.account).toBe('');
    expect(done.password).toBe('');
    // 持久化后仍然为空
    useAppStore.setState({ initialized: false });
    store().init();
    const reloaded = store().orders.find((o) => o.id === res.id)!;
    expect(reloaded.account).toBe('');
    expect(reloaded.password).toBe('');
    // 改回待完成不会恢复已清除的凭据
    store().reopenOrder(res.id);
    expect(store().orders.find((o) => o.id === res.id)).toMatchObject({ status: 'pending', account: '', password: '' });
  });
});
