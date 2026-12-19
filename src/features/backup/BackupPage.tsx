import { useRef, useState } from 'react';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast } from '@/store/uiStore';
import { Button, GlassCard } from '@/components/ui';
import { Icon } from '@/components/icons';
import { getDataStats } from '@/domain/selectors';
import { estimateBytes } from '@/data/storage';
import { MAX_BACKUP_BYTES, parseBackupText } from '@/domain/backup';
import { downloadText } from '@/lib/download';
import { formatDateTime } from '@/lib/date';
import { formatBytes } from '@/lib/format';
import { SyncPanel } from './SyncPanel';

export function BackupPage() {
  const platforms = useAppStore((s) => s.platforms);
  const messages = useAppStore((s) => s.messages);
  const games = useAppStore((s) => s.games);
  const groups = useAppStore((s) => s.groups);
  const items = useAppStore((s) => s.items);
  const orders = useAppStore((s) => s.orders);
  const meta = useAppStore((s) => s.meta);
  const settings = useAppStore((s) => s.settings);
  const exportBackup = useAppStore((s) => s.exportBackup);
  const importBackupText = useAppStore((s) => s.importBackupText);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const stats = getDataStats({ platforms, messages, games, groups, items, orders, meta, settings });
  const bytes = estimateBytes({ platforms, messages, games, groups, items, orders, meta, settings });

  const handleExport = () => {
    const res = exportBackup();
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    try {
      downloadText(res.filename, res.text, 'application/json');
      toast.success(`已导出备份：${res.filename}（保存在浏览器默认下载文件夹，通常是「下载」）`);
    } catch {
      toast.error('导出失败：浏览器未能创建下载文件');
    }
  };

  const handleImportClick = () => {
    fileRef.current?.click();
  };

  const handleFile = async (file: File | undefined | null) => {
    if (!file || busy) return;
    if (file.size > MAX_BACKUP_BYTES) {
      toast.error('备份文件过大（超过 50MB），无法导入');
      return;
    }
    setBusy(true);
    try {
      let text: string;
      try {
        text = await file.text();
      } catch {
        toast.error('导入失败：无法读取所选文件');
        return;
      }
      const parsed = parseBackupText(text);
      if (!parsed.ok) {
        toast.error(`导入失败：${parsed.error}。当前数据未被改动。`);
        return;
      }
      const s = getDataStats(parsed.data);
      const ok = await confirmDialog({
        title: '导入备份并覆盖当前数据？',
        message: `文件：${file.name}\n导出于：${formatDateTime(parsed.file.exportedAt)}\n包含：消息 ${s.messages} 条、订单 ${s.orders} 单、游戏分类 ${s.games} 个、价目项目 ${s.items} 个。\n\n导入会覆盖当前全部本地数据（当前有消息 ${stats.messages} 条、订单 ${stats.orders} 单），且无法撤销。`,
        confirmText: '确认覆盖并导入',
        cancelText: '取消',
        danger: true,
      });
      if (!ok) return;
      const res = importBackupText(text);
      if (!res.ok) {
        toast.error(`导入失败：${res.error}。当前数据未被改动。`);
        return;
      }
      toast.success('备份导入成功，数据已恢复并刷新');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h2 className="page-title">数据备份</h2>
          <p className="page-desc">查看本地数据概况，导出或导入本地备份文件，防止浏览器数据被清理导致丢失。</p>
        </div>
        <div className="page-head-actions">
          <Button icon="download" onClick={handleExport}>
            导出本地备份
          </Button>
          <Button variant="primary" icon="upload" disabled={busy} onClick={handleImportClick}>
            导入本地备份
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            aria-label="选择本地备份文件"
            data-testid="backup-file-input"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              e.target.value = '';
              void handleFile(file);
            }}
          />
        </div>
      </div>

      <div className="reminder-card" role="note">
        <div className="reminder-icon">
          <Icon name="alert" size={22} />
        </div>
        <div>
          <div className="reminder-title">清理浏览器数据前，请先导出备份</div>
          <div className="reminder-desc">
            所有消息、平台、订单和价目表只保存在当前电脑的这个浏览器本地，不会上传云端。清理浏览器数据、重装系统或更换浏览器后数据会丢失，请定期导出备份文件。
          </div>
        </div>
      </div>

      <div className="stat-grid">
        <GlassCard className="stat-card">
          <div className="stat-num" data-testid="stat-messages">{stats.messages}</div>
          <div className="stat-label">消息数</div>
        </GlassCard>
        <GlassCard className="stat-card">
          <div className="stat-num" data-testid="stat-orders">{stats.orders}</div>
          <div className="stat-label">订单数</div>
        </GlassCard>
        <GlassCard className="stat-card">
          <div className="stat-num" data-testid="stat-games">{stats.games}</div>
          <div className="stat-label">游戏分类数</div>
        </GlassCard>
        <GlassCard className="stat-card">
          <div className="stat-num" data-testid="stat-items">{stats.items}</div>
          <div className="stat-label">价目项目数</div>
        </GlassCard>
      </div>

      <div className="backup-grid">
        <GlassCard className="stack-sm">
          <h3 className="section-title">本地数据概况</h3>
          <div className="detail-kv">
            <span>平台数</span>
            <span>{stats.platforms}</span>
          </div>
          <div className="detail-kv">
            <span>价目分组数</span>
            <span>{stats.groups}</span>
          </div>
          <div className="detail-kv">
            <span>待完成订单 / 已完成订单</span>
            <span>
              {stats.pendingOrders} / {stats.doneOrders}
            </span>
          </div>
          <div className="detail-kv">
            <span>数据占用估算</span>
            <span>{formatBytes(bytes)}</span>
          </div>
          <div className="detail-kv">
            <span>最近备份时间</span>
            <span data-testid="last-backup-time">{meta.lastBackupAt ? formatDateTime(meta.lastBackupAt) : '暂无'}</span>
          </div>
        </GlassCard>

        <GlassCard className="stack-sm">
          <h3 className="section-title">备份说明</h3>
          <ul className="backup-notes">
            <li>导出：生成一个 JSON 备份文件并下载到浏览器默认下载文件夹。</li>
            <li>备份包含：平台、消息、游戏分类、价目分组、价目项目、订单与价格快照、备注等全部本地业务数据。</li>
            <li>导入：先校验文件完整性，再提示「会覆盖当前数据」，确认后才会恢复。</li>
            <li>导入失败不会破坏当前数据；导入成功后会立即刷新全部页面数据。</li>
            <li>「最近备份时间」在成功导出备份后更新。</li>
          </ul>
        </GlassCard>
      </div>
      <SyncPanel />
    </>
  );
}
