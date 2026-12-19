import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let liveContext = null;

function profileDir() {
  if (process.env.READER_PROFILE_DIR) return process.env.READER_PROFILE_DIR;
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'work-life-app', 'reader-profile');
}

function validHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function cleanError(err) {
  return String((err && err.message) || err || '未知错误').split('\n')[0].slice(0, 300);
}

async function launchContext(headless) {
  const { chromium } = await import('playwright-core');
  const dir = profileDir();
  fs.mkdirSync(dir, { recursive: true });
  const preferred = process.env.READER_BROWSER_CHANNEL || 'chrome';
  const channels = [...new Set([preferred, 'chrome', 'msedge'])];
  let lastError = null;
  for (const channel of channels) {
    try {
      const ctx = await chromium.launchPersistentContext(dir, {
        channel,
        headless,
        viewport: { width: 1280, height: 860 },
        locale: 'zh-CN',
        acceptDownloads: false,
      });
      ctx.on('close', () => {
        if (liveContext === ctx) liveContext = null;
      });
      return ctx;
    } catch (err) {
      lastError = err;
    }
  }
  const e = new Error(`无法启动读取浏览器（需要本机安装 Chrome 或 Edge）：${cleanError(lastError)}`);
  e.code = 'BROWSER_LAUNCH_FAILED';
  throw e;
}

function extractInPage(args) {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const pick = (el, selector) => {
    if (!selector) return null;
    try {
      return el.querySelector(selector);
    } catch {
      return null;
    }
  };
  let nodes = [];
  if (args.itemSelector) {
    try {
      nodes = Array.from(document.querySelectorAll(args.itemSelector));
    } catch (e) {
      return { error: `通知列表选择器无效：${cleanMessage(e)}` };
    }
  } else {
    // 通用识别：寻找页面中像“通知条目”的节点
    const candidates = Array.from(
      document.querySelectorAll('li, article, [role="listitem"], [class*="message"], [class*="msg"], [class*="notice"], [class*="notify"], [class*="notification"]'),
    );
    const timeRe = /\d{1,2}:\d{2}|\d+\s*(秒|分钟|小时|天)前|刚刚|昨天|今天|前天|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}/;
    const seenText = new Set();
    for (const el of candidates) {
      if (!(el instanceof HTMLElement)) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const text = norm(el.innerText || el.textContent);
      if (text.length < 8 || text.length > 800) continue;
      const cls = String(el.className || '');
      const keyword = /(message|msg|notice|notify|notification|item)/i.test(cls);
      if (!keyword && !timeRe.test(text)) continue;
      if (!timeRe.test(text) && !/(通知|消息|回复|私信|订单|评论|点赞|关注|系统)/.test(text)) continue;
      if (seenText.has(text)) continue;
      seenText.add(text);
      nodes.push(el);
    }
  }
  const out = [];
  const seen = new Set();
  for (const el of nodes) {
    if (!(el instanceof HTMLElement)) continue;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const fullText = norm(el.innerText || el.textContent);
    if (!fullText && !args.itemSelector) continue;
    let titleEl = pick(el, args.titleSelector);
    let contentEl = pick(el, args.contentSelector);
    let timeEl = pick(el, args.timeSelector);
    const linkEl = pick(el, args.linkSelector) || (el.matches('a[href]') ? el : el.querySelector('a[href]'));
    let title = norm(titleEl ? titleEl.textContent : '');
    let content = norm(contentEl ? contentEl.textContent : '');
    let timeText = norm(timeEl ? timeEl.textContent : '');
    if (!title && !content) {
      const lines = String(el.innerText || el.textContent || '')
        .split(/\n+/)
        .map(norm)
        .filter(Boolean);
      title = lines[0] || '';
      content = fullText;
    }
    if (!title) title = content.slice(0, 40);
    if (!content) content = title;
    if (!title && !content) continue;
    if (!timeText) {
      const m = fullText.match(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:\s+\d{1,2}:\d{2})?|\d{1,2}:\d{2}|\d+\s*(?:秒|分钟|小时|天)前|刚刚/);
      if (m) timeText = m[0];
    }
    const sourceUrl = linkEl && linkEl.href ? linkEl.href : '';
    const key = `${sourceUrl}|${title}|${content}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: title.slice(0, 200),
      content: content.slice(0, 5000),
      sourceUrl,
      timeText,
    });
    if (out.length >= args.maxItems) break;
  }
  return { notifications: out };

  function cleanMessage(e) {
    return String((e && e.message) || e || '格式错误');
  }
}

export async function openReaderWindow({ url }) {
  if (!validHttpUrl(url)) return { ok: false, code: 'INVALID_URL', error: '无效的网页地址，需以 http:// 或 https:// 开头' };
  try {
    if (!liveContext) {
      liveContext = await launchContext(false);
    }
    const page = liveContext.pages()[0] ?? (await liveContext.newPage());
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
    await page.bringToFront().catch(() => {});
    return { ok: true, pageUrl: page.url() };
  } catch (e) {
    return { ok: false, code: e.code || 'BROWSER_ERROR', error: cleanError(e) };
  }
}

export async function closeReaderWindow() {
  const ctx = liveContext;
  liveContext = null;
  if (ctx) await ctx.close().catch(() => {});
  return { ok: true };
}

export async function readNotifications(input) {
  const listUrl = String((input && input.listUrl) || '').trim();
  if (!validHttpUrl(listUrl)) return { ok: false, code: 'INVALID_URL', error: '通知页地址无效，需以 http:// 或 https:// 开头' };
  const maxItems = Math.min(100, Math.max(1, Number(input.maxItems) || 30));
  const args = {
    itemSelector: String(input.itemSelector || '').trim().slice(0, 300),
    titleSelector: String(input.titleSelector || '').trim().slice(0, 300),
    contentSelector: String(input.contentSelector || '').trim().slice(0, 300),
    linkSelector: String(input.linkSelector || '').trim().slice(0, 300),
    timeSelector: String(input.timeSelector || '').trim().slice(0, 300),
    maxItems,
  };
  let ctx = liveContext;
  let temp = false;
  let page = null;
  try {
    if (!ctx) {
      ctx = await launchContext(true);
      temp = true;
    }
    page = await ctx.newPage();
    await page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(1200);
    const result = await page.evaluate(extractInPage, args);
    if (result && result.error) {
      return { ok: false, code: 'INVALID_SELECTOR', error: result.error, pageUrl: page.url() };
    }
    const notifications = (result && result.notifications) || [];
    if (notifications.length === 0) {
      return {
        ok: false,
        code: 'NO_ITEMS',
        error: '未读取到通知。请确认已在读取窗口中登录该平台、通知页地址正确；如平台已改版，请在平台管理中调整通知列表 / 标题等选择器，或使用手动录入。',
        pageUrl: page.url(),
      };
    }
    return { ok: true, notifications, pageUrl: page.url() };
  } catch (e) {
    return { ok: false, code: 'READ_FAILED', error: `读取失败：${cleanError(e)}` };
  } finally {
    if (page) await page.close().catch(() => {});
    if (temp) await ctx.close().catch(() => {});
  }
}

export async function shutdownReader() {
  await closeReaderWindow();
}
