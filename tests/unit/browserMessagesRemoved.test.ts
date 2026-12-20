import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('browser app: messages feature removed', () => {
  it('has no messages page components, routes, nav entry, topbar manual-entry button or home message section', () => {
    expect(fs.existsSync(path.join(ROOT, 'src', 'features', 'messages'))).toBe(false);
    const app = read('src/App.tsx');
    expect(app).not.toContain('MessagesPage');
    expect(app).not.toContain('/messages');
    const shell = read('src/components/layout/AppShell.tsx');
    expect(shell).not.toContain('消息聚合');
    expect(shell).not.toContain('手动录入消息');
    expect(shell).not.toContain('GlobalManualMessageModal');
    expect(shell).not.toContain("to: '/messages'");
    // 导航只保留四个入口：首页 / 代肝订单 / 价目表管理 / 数据备份
    expect(shell.match(/to: '\//g)?.length).toBe(4);
    const home = read('src/features/home/HomePage.tsx');
    expect(home).not.toContain('HomeMessages');
    expect(home).not.toContain('home-messages');
    expect(home).not.toContain('消息聚合');
    const backup = read('src/features/backup/BackupPage.tsx');
    expect(backup).not.toContain('stat-messages');
    expect(backup).not.toContain('消息数');
    const ui = read('src/store/uiStore.ts');
    expect(ui).not.toContain('manualMessage');
  });

  it('keeps data-layer compatibility fields so old backups and sync files still load', () => {
    const types = read('src/data/types.ts');
    expect(types).toContain('messages: Message[]');
    expect(types).toContain('platforms: Platform[]');
    const schema = read('src/data/schema.ts');
    expect(schema).toContain('messages: z.array(messageSchema)');
  });
});
