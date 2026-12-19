import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Message, MessageSource, Platform } from '@/data/types';
import { useAppStore } from '@/store/appStore';
import { confirmDialog, toast, useUiStore } from '@/store/uiStore';
import {
  Badge,
  Button,
  EmptyState,
  FilterChip,
  GlassCard,
  IconButton,
  SearchInput,
  SegmentedControl,
  Select,
} from '@/components/ui';
import { Icon } from '@/components/icons';
import {
  EMPTY_MESSAGE_FILTER,
  filterMessages,
  groupMessagesByPlatform,
  messageExcerpt,
  messageTitle,
  type MessageFilter,
} from '@/domain/selectors';
import { unsupportedReaderMessage } from '@/domain/notificationReader';
import { formatDateTime } from '@/lib/date';
import { EmbeddedWebPanel } from './EmbeddedWebPanel';
import { MessageDetailDrawer } from './MessageDetailDrawer';
import { MessageFormModal } from './MessageFormModal';
import { PlatformFormModal, PlatformManagerDrawer } from './PlatformModals';
import { AutoReadModal } from './AutoReadModal';

const SOURCE_LABEL: Record<MessageSource, string> = { web: '网页读取', manual: '手动录入', paste: '粘贴' };
const MODE_LABEL: Record<Platform['openMode'], string> = { embed: 'App 内网页', external: '新标签', manual: '仅手动' };

export function MessagesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const platforms = useAppStore((s) => s.platforms);
  const messages = useAppStore((s) => s.messages);
  const toggleMessagePin = useAppStore((s) => s.toggleMessagePin);
  const setMessageRead = useAppStore((s) => s.setMessageRead);
  const setMessageHandled = useAppStore((s) => s.setMessageHandled);
  const deleteMessage = useAppStore((s) => s.deleteMessage);
  const openManualMessage = useUiStore((s) => s.openManualMessage);

  const [filter, setFilter] = useState<MessageFilter>({ ...EMPTY_MESSAGE_FILTER });
  const [panelPlatformId, setPanelPlatformId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [autoReadOpen, setAutoReadOpen] = useState(false);
  const [platformForm, setPlatformForm] = useState<{ open: boolean; platform: Platform | null }>({ open: false, platform: null });
  const [editMessage, setEditMessage] = useState<Message | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const focusParam = searchParams.get('focus');
  const platformParam = searchParams.get('platform');
  const manageParam = searchParams.get('manage');
  const handledFocus = useRef<string | null>(null);
  const handledPlatform = useRef<string | null>(null);

  const patchFilter = (patch: Partial<MessageFilter>) => setFilter((prev) => ({ ...prev, ...patch }));

  const openPlatform = (p: Platform) => {
    if (p.openMode === 'manual' || !p.url) {
      toast.info(`「${p.name}」仅支持手动录入，已打开录入窗口`);
      openManualMessage(p.id);
      return;
    }
    if (p.openMode === 'external') {
      window.open(p.url, '_blank', 'noopener,noreferrer');
      return;
    }
    setPanelPlatformId(p.id);
  };

  // 处理 ?focus=messageId：定位消息并打开详情
  useEffect(() => {
    if (!focusParam || handledFocus.current === focusParam) return;
    const m = messages.find((x) => x.id === focusParam);
    if (!m) return;
    handledFocus.current = focusParam;
    setSelectedId(m.id);
    const t = setTimeout(() => {
      document.getElementById(`msg-row-${m.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 100);
    return () => clearTimeout(t);
  }, [focusParam, messages]);

  // 处理 ?platform=id：打开对应网页面板或跳转
  useEffect(() => {
    if (!platformParam || handledPlatform.current === platformParam) return;
    const p = platforms.find((x) => x.id === platformParam);
    if (!p) return;
    handledPlatform.current = platformParam;
    if (p.openMode === 'embed' && p.url) setPanelPlatformId(p.id);
    else if (p.openMode === 'external' && p.url) window.open(p.url, '_blank', 'noopener,noreferrer');
    else openManualMessage(p.id);
  }, [platformParam, platforms, openManualMessage]);

  // 处理 ?manage=1：打开平台管理并清理参数
  useEffect(() => {
    if (manageParam !== '1') return;
    setManagerOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('manage');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manageParam]);

  const filtered = useMemo(() => filterMessages(messages, filter), [messages, filter]);
  const grouped = useMemo(() => groupMessagesByPlatform(filtered, platforms), [filtered, platforms]);
  const panelPlatform = platforms.find((p) => p.id === panelPlatformId) ?? null;
  const selectedMessage = messages.find((m) => m.id === selectedId) ?? null;
  const enabledPlatforms = platforms.filter((p) => p.enabled);
  const hasFilter =
    !!(filter.keyword ?? '').trim() ||
    filter.platform !== 'all' ||
    filter.read !== 'all' ||
    filter.handled !== 'all' ||
    filter.pinned !== 'all' ||
    filter.source !== 'all';

  const jumpPlatform = (m: Message) => {
    const p = platforms.find((x) => x.id === m.platformId);
    if (!p) {
      toast.info('原平台已删除，仅保留这条消息记录');
      return;
    }
    openPlatform(p);
  };

  const handleMarkRead = (m: Message) => setMessageRead(m.id, !m.read);
  const handleMarkHandled = (m: Message) => {
    const next = !m.handled;
    setMessageHandled(m.id, next);
    if (next && !m.read) setMessageRead(m.id, true);
  };

  const handleDelete = async (m: Message) => {
    const ok = await confirmDialog({
      title: '删除这条消息？',
      message: `「${messageTitle(m)}」将被永久删除，无法恢复。`,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    deleteMessage(m.id);
    if (selectedId === m.id) setSelectedId(null);
    toast.success('消息已删除');
  };

  const clearFilters = () => setFilter({ ...EMPTY_MESSAGE_FILTER });
  const toggleGroup = (key: string) => setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <>
      <div className="page-head">
        <div>
          <h2 className="page-title">消息聚合</h2>
          <p className="page-desc">统一管理各平台网页入口、消息收件箱和手动补录。第一版不自动抓取所有平台后台消息，读不到时请手动录入。</p>
        </div>
        <div className="page-head-actions">
          <Button icon="refresh" onClick={() => setAutoReadOpen(true)}>
            自动读取通知
          </Button>
          <Button icon="globe" onClick={() => setManagerOpen(true)}>
            管理平台
          </Button>
          <Button variant="primary" icon="note" onClick={() => openManualMessage(panelPlatformId)}>
            手动录入消息
          </Button>
        </div>
      </div>

      <GlassCard className="platform-bar">
        <div className="platform-bar-title">平台网页入口</div>
        <div className="platform-pills">
          {enabledPlatforms.length === 0 && <span className="muted">还没有启用的平台，请在「管理平台」中添加。</span>}
          {enabledPlatforms.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`platform-pill ${panelPlatformId === p.id ? 'active' : ''}`}
              onClick={() => openPlatform(p)}
              title={`${MODE_LABEL[p.openMode]}：${p.url || '无网页地址'}`}
            >
              <Icon name="globe" size={15} />
              <span>{p.name}</span>
              <span className="platform-pill-mode">{MODE_LABEL[p.openMode]}</span>
            </button>
          ))}
          <button type="button" className="platform-pill platform-pill-add" onClick={() => setPlatformForm({ open: true, platform: null })}>
            <Icon name="plus" size={15} />
            <span>添加平台</span>
          </button>
        </div>
      </GlassCard>

      <div className="notice-bar">
        <Icon name="lock" size={16} />
        <span className="grow">
          {panelPlatform
            ? unsupportedReaderMessage(panelPlatform.name)
            : '第三方网页通知无法自动读取：请打开平台网页版自行登录查看，再把需要记录的通知手动录入 / 粘贴到收件箱。'}
        </span>
        <Button size="sm" icon="note" onClick={() => openManualMessage(panelPlatformId)}>
          手动录入
        </Button>
      </div>

      <div className={`messages-layout ${panelPlatform ? 'has-panel' : ''}`}>
        <GlassCard className="inbox-panel">
          <div className="section-head">
            <div className="row row-wrap">
              <h3 className="section-title">统一收件箱</h3>
              <span className="muted">
                {filtered.length} / {messages.length} 条
              </span>
            </div>
            {hasFilter && (
              <Button size="sm" icon="refresh" onClick={clearFilters}>
                清空筛选
              </Button>
            )}
          </div>

          <div className="filter-bar">
            <div className="filter-row">
              <SearchInput
                className="grow"
                value={filter.keyword ?? ''}
                onChange={(v) => patchFilter({ keyword: v })}
                placeholder="搜索标题、内容、备注"
                ariaLabel="搜索消息"
              />
              <Select
                aria-label="按平台筛选"
                value={filter.platform}
                onChange={(e) => patchFilter({ platform: e.target.value })}
                className="filter-select"
              >
                <option value="all">全部平台</option>
                {platforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                <option value="__none__">未知平台</option>
              </Select>
              <Select
                aria-label="按来源筛选"
                value={filter.source}
                onChange={(e) => patchFilter({ source: e.target.value as MessageFilter['source'] })}
                className="filter-select"
              >
                <option value="all">全部来源</option>
                <option value="web">网页读取</option>
                <option value="manual">手动录入</option>
                <option value="paste">粘贴</option>
              </Select>
            </div>
            <div className="filter-row">
              <SegmentedControl
                ariaLabel="阅读状态"
                value={filter.read ?? 'all'}
                onChange={(v) => patchFilter({ read: v })}
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'unread', label: '未读' },
                  { value: 'read', label: '已读' },
                ]}
              />
              <SegmentedControl
                ariaLabel="处理状态"
                value={filter.handled ?? 'all'}
                onChange={(v) => patchFilter({ handled: v })}
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'pending', label: '待处理' },
                  { value: 'done', label: '已处理' },
                ]}
              />
              <FilterChip active={filter.pinned === 'pinned'} onClick={() => patchFilter({ pinned: filter.pinned === 'pinned' ? 'all' : 'pinned' })}>
                仅置顶
              </FilterChip>
            </div>
          </div>

          {messages.length === 0 ? (
            <EmptyState
              icon="inbox"
              title="收件箱还没有消息"
              description="可以添加平台并打开网页版查看，或者手动录入 / 粘贴一条消息。"
              actions={
                <>
                  <Button variant="primary" icon="note" onClick={() => openManualMessage(panelPlatformId)}>
                    手动录入消息
                  </Button>
                  <Button icon="globe" onClick={() => setManagerOpen(true)}>
                    管理平台
                  </Button>
                </>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon="search"
              title="筛选无结果"
              description="当前筛选条件下没有消息，可以清空筛选查看全部。"
              actions={<Button onClick={clearFilters}>清空筛选</Button>}
            />
          ) : (
            <div className="msg-list msg-groups">
              {grouped.map((g) => {
                const collapsed = !!collapsedGroups[g.key];
                return (
                  <section key={g.key} className={`msg-group ${collapsed ? 'collapsed' : ''}`} data-testid="msg-group">
                    <button
                      type="button"
                      className="msg-group-head"
                      aria-expanded={!collapsed}
                      aria-label={`${collapsed ? '展开' : '收起'}平台分组 ${g.name}`}
                      onClick={() => toggleGroup(g.key)}
                    >
                      <span className="msg-group-arrow">
                        <Icon name={collapsed ? 'chevronRight' : 'down'} size={15} />
                      </span>
                      <span className="msg-group-name">{g.name}</span>
                      <span className="msg-group-count">{g.total} 条</span>
                      {g.unread > 0 && <Badge tone="blue">{g.unread} 未读</Badge>}
                      {g.pending > 0 && <Badge tone="amber">{g.pending} 待处理</Badge>}
                    </button>
                    {!collapsed && (
                      <div className="msg-group-list">
                        {g.messages.map((m) => (
                          <div
                            key={m.id}
                            id={`msg-row-${m.id}`}
                            className={`msg-row ${!m.read ? 'unread' : ''} ${selectedId === m.id ? 'selected' : ''}`}
                          >
                            <button type="button" className="msg-row-main" onClick={() => setSelectedId(m.id)}>
                              <div className="msg-row-top">
                                {!m.read && <span className="unread-dot" aria-label="未读" />}
                                {m.pinned && <Icon name="pin" size={13} className="pin-icon" />}
                                <span className="msg-platform">{m.platformNameSnapshot || '未知平台'}</span>
                                <span className="msg-title">{messageTitle(m)}</span>
                              </div>
                              <div className="msg-excerpt">{messageExcerpt(m)}</div>
                              <div className="msg-meta">
                                <span>{formatDateTime(m.receivedAt)}</span>
                                <span>·</span>
                                <span>{SOURCE_LABEL[m.sourceType]}</span>
                                {m.handled ? <Badge tone="green">已处理</Badge> : <Badge tone="amber">待处理</Badge>}
                                {m.pinned && <Badge tone="violet">置顶</Badge>}
                                {!m.read && <Badge tone="blue">未读</Badge>}
                              </div>
                            </button>
                            <div className="msg-row-actions">
                              <IconButton
                                icon="pin"
                                label={m.pinned ? '取消置顶' : '置顶'}
                                tone={m.pinned ? 'primary' : 'default'}
                                onClick={() => toggleMessagePin(m.id)}
                              />
                              <IconButton
                                icon="eye"
                                label={m.read ? '标为未读' : '标为已读'}
                                onClick={() => handleMarkRead(m)}
                              />
                              <IconButton
                                icon="check"
                                label={m.handled ? '标为待处理' : '标为已处理'}
                                tone={m.handled ? 'primary' : 'default'}
                                onClick={() => handleMarkHandled(m)}
                              />
                              <IconButton icon="external" label="跳转原平台" onClick={() => jumpPlatform(m)} />
                              <IconButton icon="trash" label="删除消息" tone="danger" onClick={() => handleDelete(m)} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </GlassCard>

        {panelPlatform && <EmbeddedWebPanel platform={panelPlatform} onClose={() => setPanelPlatformId(null)} />}
      </div>

      <PlatformManagerDrawer open={managerOpen} onClose={() => setManagerOpen(false)} />
      <AutoReadModal
        open={autoReadOpen}
        onClose={() => setAutoReadOpen(false)}
        onManage={() => setManagerOpen(true)}
      />
      <PlatformFormModal
        open={platformForm.open}
        platform={platformForm.platform}
        onClose={() => setPlatformForm({ open: false, platform: null })}
      />
      <MessageDetailDrawer
        message={selectedMessage}
        onClose={() => setSelectedId(null)}
        onEdit={(m) => setEditMessage(m)}
        onJumpPlatform={jumpPlatform}
      />
      <MessageFormModal
        open={!!editMessage}
        message={editMessage}
        onClose={() => setEditMessage(null)}
      />
    </>
  );
}
