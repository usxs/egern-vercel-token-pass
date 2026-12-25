import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = join(here, '..', 'vercel-token-pass-usage.js');
const source = await readFile(sourcePath, 'utf8');
const runnable = source.replace('export default async function', 'async function __widget');
const widget = new Function(runnable + '\nreturn __widget;')();

const now = Date.now();
const iso = (ms) => new Date(now + ms).toISOString();

const passBody = {
  balance: '38.57',
  total_used: '1.90',
  token_pass: {
    granted: '5.00',
    remaining: '3.10',
    resets_at: iso(22 * 86400e3 + 6 * 3600e3),
    window: {
      limit: '1.00',
      used: '0.62',
      started_at: iso(-1 * 3600e3 - 50 * 60e3),
      resets_at: iso(3 * 3600e3 + 10 * 60e3),
    },
  },
};

const plusBody = {
  balance: '38.57',
  total_used: '7.50',
  token_pass: {
    granted: '20.00',
    remaining: '12.50',
    resets_at: iso(22 * 86400e3 + 6 * 3600e3),
    window: null,
  },
};

const noPassBody = { balance: '38.57', total_used: '0.00', token_pass: null };

const exhaustedBody = {
  balance: '38.57',
  total_used: '5.00',
  token_pass: {
    granted: '5.00',
    remaining: '0.00',
    resets_at: iso(9 * 86400e3 + 2 * 3600e3),
    window: {
      limit: '1.00',
      used: '1.00',
      started_at: iso(-4 * 3600e3),
      resets_at: iso(42 * 60e3),
    },
  },
};

// Real parsed usage for the stale-cache card.
const cacheSourceCtx = makeCtx('systemMedium', passBody);
await widget(cacheSourceCtx);
const cachedSnapshot = structuredClone(cacheSourceCtx._storage.get('vercel_token_pass_snapshot_v2'));
cachedSnapshot.fetchedAt = now - 3 * 3600e3;

function makeCtx(family, body, { cache = null, env = {} } = {}) {
  const storage = new Map();
  if (cache) storage.set('vercel_token_pass_snapshot_v2', cache);
  return {
    widgetFamily: family,
    env: { VERCEL_AI_GATEWAY_API_KEY: 'sk-preview', ...env },
    storage: {
      getJSON(key) {
        return storage.has(key) ? storage.get(key) : null;
      },
      setJSON(key, value) {
        storage.set(key, value);
      },
    },
    http: {
      async get() {
        if (body === 'offline') throw new Error('offline');
        return {
          status: 200,
          async json() {
            return body;
          },
        };
      },
    },
    _storage: storage,
  };
}

const css = `
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body {
    width: 800px;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif;
    background: #E8EDF3;
    color: #101820;
    padding: 32px 30px 36px;
  }
  h1 { font-size: 18px; margin: 0 0 4px; font-weight: 700; }
  .sub { font-size: 12px; opacity: .55; margin-bottom: 24px; }
  .grid { display: flex; flex-wrap: wrap; gap: 28px 34px; align-items: flex-start; }
  .item { display: flex; flex-direction: column; gap: 9px; }
  .caption { font-size: 11px; letter-spacing: .02em; opacity: .5; white-space: nowrap; }
  .widget { overflow: hidden; box-shadow: 0 12px 30px rgba(15, 28, 45, .10); }
  .medium { width: 364px; height: 170px; border-radius: 26px; }
  .small { width: 170px; height: 170px; border-radius: 24px; }
  .text { white-space: pre-wrap; overflow: hidden; word-break: break-word; }
  .icon-vector { display: block; width: 100%; height: 100%; }
  h2 { font-size: 14px; margin: 32px 0 12px; font-weight: 700; }
  .lock-strip {
    display: flex; flex-wrap: wrap; align-items: flex-end; gap: 26px 30px;
    padding: 24px 26px 20px; border-radius: 22px;
    background: linear-gradient(135deg, #1C2738, #3B2E52 55%, #123A46);
    color: #fff;
  }
  .lock-item { display: flex; flex-direction: column; align-items: center; gap: 9px; }
  .lock-caption { font-size: 11px; opacity: .68; color: #fff; white-space: nowrap; }
  .lock-inline {
    display: flex; align-items: center; height: 27px; padding: 0 12px;
    border-radius: 14px; background: rgba(8, 12, 18, .44); white-space: nowrap;
  }
  .lock-inline .widget-body { height: auto !important; width: auto !important; align-items: center; justify-content: center; }
  .lock-inline .text { white-space: nowrap; }
  .lock-circle {
    width: 78px; height: 78px; border-radius: 50%; display: flex;
    align-items: center; justify-content: center; padding: 4px;
    background: rgba(8, 12, 18, .44); overflow: hidden;
  }
  .lock-rect {
    width: 166px; height: 78px; border-radius: 16px; display: flex;
    align-items: center; padding: 8px 12px; background: rgba(8, 12, 18, .44); overflow: hidden;
  }
`;

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function resolve(color, dark) {
  if (!color) return undefined;
  if (typeof color === 'string') return color;
  return dark ? color.dark : color.light;
}

function padding(value) {
  if (value === undefined) return undefined;
  if (typeof value === 'number') return `${value}px`;
  if (value.length === 2) return `${value[0]}px ${value[1]}px`;
  return value.map((n) => `${n}px`).join(' ');
}

function weight(value) {
  if (value === 'light') return 300;
  if (value === 'regular') return 400;
  if (value === 'medium') return 500;
  if (value === 'semibold') return 600;
  if (value === 'bold') return 700;
  if (value === 'heavy') return 800;
  return 400;
}

function iconSvg(name, color) {
  const c = color || 'currentColor';
  if (name === 'triangle.fill') {
    return `<svg class="icon-vector" viewBox="0 0 24 24" style="color:${c}"><path d="M12 3.2 2.6 20h18.8L12 3.2z" fill="currentColor"/></svg>`;
  }
  if (name === 'creditcard.fill') {
    return `<svg class="icon-vector" viewBox="0 0 24 24" fill="none" style="color:${c}"><rect x="2.5" y="5" width="19" height="14" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 9.5h19" stroke="currentColor" stroke-width="1.8"/><path d="M6 14.5h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
  if (name === 'key.fill') {
    return `<svg class="icon-vector" viewBox="0 0 24 24" fill="none" style="color:${c}"><circle cx="8" cy="12" r="4.2" stroke="currentColor" stroke-width="2"/><path d="M12 12h9M18 12v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  }
  if (name === 'exclamationmark.triangle.fill') {
    return `<svg class="icon-vector" viewBox="0 0 24 24" fill="none" style="color:${c}"><path d="M12 3 2.5 20h19L12 3z" fill="currentColor"/><rect x="11" y="9" width="2" height="6" rx="1" fill="#fff"/><circle cx="12" cy="18" r="1.2" fill="#fff"/></svg>`;
  }
  if (name === 'wifi.exclamationmark') {
    return `<svg class="icon-vector" viewBox="0 0 24 24" fill="none" style="color:${c}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 9.2c5-4.2 13-4.2 18 0"/><path d="M6.4 12.6c3.1-2.5 8.1-2.5 11.2 0"/><path d="M9.8 16c1.3-1 3.1-1 4.4 0"/><circle cx="12" cy="19.2" r="1" fill="currentColor" stroke="none"/></svg>`;
  }
  return `<span style="font-size:12px;color:${c}">!</span>`;
}

function relative(date) {
  const diff = Date.now() - Date.parse(date);
  const minutes = Math.max(0, Math.floor(diff / 60000));
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

function textContent(node) {
  return node.type === 'date' ? relative(node.date) : node.text;
}

function align(value) {
  if (value === 'start') return 'flex-start';
  if (value === 'end') return 'flex-end';
  return value || 'center';
}

function render(node, dark, parentDir = 'column') {
  switch (node.type) {
    case 'widget': {
      const style = [
        'display:flex',
        'flex-direction:column',
        'width:100%',
        'height:100%',
        'overflow:hidden',
        node.padding !== undefined ? `padding:${padding(node.padding)}` : '',
        node.backgroundColor ? `background:${resolve(node.backgroundColor, dark)}` : '',
      ]
        .filter(Boolean)
        .join(';');
      return `<div class="widget-body" style="${style}">${(node.children || [])
        .map((child) => render(child, dark, 'column'))
        .join('')}</div>`;
    }

    case 'stack': {
      const direction = node.direction || 'row';
      const style = ['display:flex', `flex-direction:${direction}`];
      if (node.gap !== undefined) style.push(`gap:${node.gap}px`);
      if (node.padding !== undefined) style.push(`padding:${padding(node.padding)}`);
      style.push(`align-items:${align(node.alignItems)}`);
      if (node.width !== undefined) style.push(`width:${node.width}px`, 'flex:none');
      if (node.height !== undefined) style.push(`height:${node.height}px`, 'flex:none');
      if (node.flex !== undefined) style.push(`flex:${node.flex} 1 0px`);
      if (node.backgroundColor) style.push(`background:${resolve(node.backgroundColor, dark)}`);
      if (node.borderRadius !== undefined) {
        style.push(`border-radius:${node.borderRadius === 'auto' ? '26px' : `${node.borderRadius}px`}`);
      }
      if (node.borderWidth) {
        style.push(`border:${node.borderWidth}px solid ${resolve(node.borderColor, dark)}`);
      }
      if (node.backgroundGradient) {
        const g = node.backgroundGradient;
        style.push(
          `background:linear-gradient(135deg, ${resolve(g.colors[0], dark)}, ${resolve(
            g.colors[g.colors.length - 1],
            dark
          )})`
        );
      }

      const hasElasticChild = (node.children || []).some(
        (child) => child.type === 'spacer' && child.length === undefined
      );
      const isFixedBox = node.width !== undefined || node.height !== undefined;
      if (parentDir === 'column' && !isFixedBox && node.flex === undefined) {
        if (direction === 'column') {
          style.push('width:100%');
        } else if (hasElasticChild) {
          style.push('width:100%');
        }
      }

      return `<div style="${style.join(';')}">${(node.children || [])
        .map((child) => render(child, dark, direction))
        .join('')}</div>`;
    }

    case 'text': {
      const baseSize = typeof node.font.size === 'number' ? node.font.size : 17;
      const minScale = Number.isFinite(node.minScale) ? node.minScale : 0.78;
      const maxLines = node.maxLines || 1;
      const style = [
        'font-size:' + baseSize + 'px',
        'font-weight:' + weight(node.font.weight),
        'color:' + (resolve(node.textColor, dark) || (dark ? '#F2F7FD' : '#0B1523')),
        'line-height:1.25',
      ];
      if (node.font.family) style.push(`font-family:${node.font.family}, Menlo, monospace`);
      if (maxLines === 1) style.push('white-space:nowrap', 'text-overflow:ellipsis');
      if (maxLines > 1) {
        style.push('display:-webkit-box', `-webkit-line-clamp:${maxLines}`, '-webkit-box-orient:vertical');
      }
      if (node.textAlign) style.push(`text-align:${node.textAlign}`, 'width:100%');
      if (node.flex !== undefined) style.push(`flex:${node.flex} 1 0px`);
      style.push('flex-shrink:0');
      return `<div class="text" data-size="${baseSize}" data-min-scale="${minScale}" data-max-lines="${maxLines}" style="${style.join(';')}">${esc(
        textContent(node)
      )}</div>`;
    }

    case 'image': {
      const color = resolve(node.color, dark) || 'currentColor';
      const style = [
        `width:${node.width || 16}px`,
        `height:${node.height || 16}px`,
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'flex:none',
      ];
      if (node.flex !== undefined) style.push(`flex:${node.flex} 1 0px`);
      return `<div style="${style.join(';')}">${iconSvg(node.src.replace('sf-symbol:', ''), color)}</div>`;
    }

    case 'spacer': {
      if (node.length !== undefined) {
        return `<div style="flex:0 0 ${node.length}px"></div>`;
      }
      const grow = node.flex === undefined ? 1 : node.flex;
      return `<div style="flex:${grow} 1 0px"></div>`;
    }

    case 'date': {
      const baseSize = typeof node.font.size === 'number' ? node.font.size : 17;
      const minScale = Number.isFinite(node.minScale) ? node.minScale : 0.8;
      const style = [
        'font-size:' + baseSize + 'px',
        'font-weight:' + weight(node.font.weight),
        'color:' + (resolve(node.textColor, dark) || (dark ? '#F2F7FD' : '#0B1523')),
        'white-space:nowrap',
        'flex:none',
      ];
      return `<div class="text" data-size="${baseSize}" data-min-scale="${minScale}" data-max-lines="1" style="${style.join(
        ';'
      )}">${esc(relative(node.date))}</div>`;
    }

    default:
      return '';
  }
}

async function renderDsl(family, body, options = {}) {
  return widget(makeCtx(family, body, options));
}

const cards = [];

async function addHome(name, family, body, dark, options = {}) {
  const dsl = await renderDsl(family, body, options);
  const size = family === 'systemSmall' ? 'small' : 'medium';
  cards.push(
    `<div class="item"><div class="widget ${size}">${render(dsl, dark)}</div><div class="caption">${esc(name)}</div></div>`
  );
}

await addHome('中号 · 正常使用 · 浅色', 'systemMedium', passBody, false);
await addHome('小号 · 正常使用 · 浅色', 'systemSmall', passBody, false);
await addHome('中号 · 正常使用 · 深色', 'systemMedium', passBody, true);
await addHome('小号 · 正常使用 · 深色', 'systemSmall', passBody, true);
await addHome('中号 · Token Pass Plus · 浅色', 'systemMedium', plusBody, false);
await addHome('小号 · Token Pass Plus · 浅色', 'systemSmall', plusBody, false);
await addHome('中号 · 没有 Token Pass · 浅色', 'systemMedium', noPassBody, false);
await addHome('小号 · 没有 Token Pass · 浅色', 'systemSmall', noPassBody, false);
await addHome('中号 · 月度额度用尽 · 浅色', 'systemMedium', exhaustedBody, false);
await addHome('小号 · 离线缓存 · 浅色', 'systemSmall', 'offline', false, {
  cache: cachedSnapshot,
});
await addHome('中号 · 未配置 Key · 浅色', 'systemMedium', null, false, {
  env: { VERCEL_AI_GATEWAY_API_KEY: '' },
});
await addHome('小号 · 未配置 Key · 深色', 'systemSmall', null, true, {
  env: { VERCEL_AI_GATEWAY_API_KEY: '' },
});
await addHome('中号 · 网络不可用 · 深色', 'systemMedium', 'offline', true);
await addHome('中号 · GLM 5.3 等值折算 · 浅色', 'systemMedium', passBody, false, {
  env: { TOKEN_PASS_MODEL: 'GLM 5.3' },
});
await addHome('中号 · GLM 5.4 等值折算 · 浅色', 'systemMedium', passBody, false, {
  env: { TOKEN_PASS_MODEL: 'GLM 5.4' },
});
await addHome('小号 · DeepSeek 1214 闲时折算 · 浅色', 'systemSmall', passBody, false, {
  env: { TOKEN_PASS_MODEL: 'DeepSeek V4.1 Flash 1214（闲时）' },
});
await addHome('中号 · Plus · DeepSeek 闲时折算 · 深色', 'systemMedium', plusBody, true, {
  env: { TOKEN_PASS_MODEL: 'DeepSeek V4.1 Flash（闲时）' },
});
await addHome('小号 · Plus · GLM 5.3 折算 · 浅色', 'systemSmall', plusBody, false, {
  env: { TOKEN_PASS_MODEL: 'GLM 5.3' },
});
await addHome('中号 · Plus · DeepSeek 1214 峰时对比 · 深色', 'systemMedium', plusBody, true, {
  env: { TOKEN_PASS_MODEL: 'DeepSeek V4.1 Flash 1214（峰时）' },
});
await addHome('小号 · 已用尽 · GLM 5.3 折算 · 浅色', 'systemSmall', exhaustedBody, false, {
  env: { TOKEN_PASS_MODEL: 'GLM 5.3' },
});
await addHome(
  '小号 · 没有 Token Pass · 大额余额 · 浅色',
  'systemSmall',
  { balance: '12345.67', total_used: '0.00', token_pass: null },
  false
);

async function lockItem(caption, className, family, body) {
  const dsl = await renderDsl(family, body);
  return `<div class="lock-item"><div class="${className}">${render(dsl, true)}</div><div class="lock-caption">${esc(
    caption
  )}</div></div>`;
}

const lockItems = [
  await lockItem('单行 · 正常使用', 'lock-inline', 'accessoryInline', passBody),
  await lockItem('圆形 · 正常使用', 'lock-circle', 'accessoryCircular', passBody),
  await lockItem('矩形 · 正常使用', 'lock-rect', 'accessoryRectangular', passBody),
  await lockItem('单行 · Plus', 'lock-inline', 'accessoryInline', plusBody),
  await lockItem('圆形 · 无 Pass', 'lock-circle', 'accessoryCircular', noPassBody),
  await lockItem('矩形 · 无 Pass', 'lock-rect', 'accessoryRectangular', noPassBody),
];

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vercel Token Pass · Egern Widget Preview</title>
<style>${css}</style>
</head>
<body>
  <h1>Vercel Token Pass · Egern Widget</h1>
  <div class="sub">本地 DSL 预览 · 中号 364 × 170 / 小号 170 × 170 · 数值为模拟数据 · 支持按模型等值折算 · 点按刷新数据</div>
  <div class="grid">
    ${cards.join('\n    ')}
  </div>
  <h2>锁屏小组件（附加尺寸）</h2>
  <div class="lock-strip">
    ${lockItems.join('\n    ')}
  </div>
  <script>
    // Approximate Egern's SwiftUI minScale behaviour and audit every text node
    // against its ancestors' content boxes. Any remaining overflow is flagged
    // with data-overflow="1" and counted in document.title ("height|issues").
    function contentBox(el) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const pl = parseFloat(cs.paddingLeft) || 0;
      const pr = parseFloat(cs.paddingRight) || 0;
      const pt = parseFloat(cs.paddingTop) || 0;
      const pb = parseFloat(cs.paddingBottom) || 0;
      const bl = parseFloat(cs.borderLeftWidth) || 0;
      const br = parseFloat(cs.borderRightWidth) || 0;
      const bt = parseFloat(cs.borderTopWidth) || 0;
      const bb = parseFloat(cs.borderBottomWidth) || 0;
      return { left: r.left + bl + pl, right: r.right - br - pr, top: r.top + bt + pt, bottom: r.bottom - bb - pb };
    }

    function allowedBox(el) {
      const card = el.closest('.widget, .lock-rect, .lock-circle, .lock-inline');
      if (!card) return null;
      let box = { left: -1e9, right: 1e9, top: -1e9, bottom: 1e9 };
      let cur = el.parentElement;
      while (cur) {
        if (cur.classList.contains('widget-body') || cur.classList.contains('widget') || cur === card) {
          const cb = contentBox(cur);
          box.left = Math.max(box.left, cb.left);
          box.right = Math.min(box.right, cb.right);
          box.top = Math.max(box.top, cb.top);
          box.bottom = Math.min(box.bottom, cb.bottom);
        } else {
          const cb = contentBox(cur);
          box.left = Math.max(box.left, cb.left);
          box.right = Math.min(box.right, cb.right);
          box.top = Math.max(box.top, cb.top);
          box.bottom = Math.min(box.bottom, cb.bottom);
        }
        if (cur === card) break;
        cur = cur.parentElement;
      }
      const cardBox = contentBox(card);
      box.left = Math.max(box.left, cardBox.left);
      box.right = Math.min(box.right, cardBox.right);
      box.top = Math.max(box.top, cardBox.top);
      box.bottom = Math.min(box.bottom, cardBox.bottom);
      return box;
    }

    function overflowOf(el) {
      const box = allowedBox(el);
      if (!box) return false;
      const r = el.getBoundingClientRect();
      const eps = 0.6;
      return r.left < box.left - eps || r.right > box.right + eps || r.top < box.top - eps || r.bottom > box.bottom + eps;
    }

    function fitPreview() {
      const texts = [...document.querySelectorAll('.text[data-min-scale]')];
      for (let pass = 0; pass < 80; pass++) {
        let changed = false;
        for (const el of texts) {
          if (el.dataset.maxLines !== '1') continue;
          const card = el.closest('.widget, .lock-rect, .lock-circle, .lock-inline');
          if (!card || el.closest('.lock-inline')) continue;
          const r = el.getBoundingClientRect();
          const box = allowedBox(el);
          if (!box) continue;
          const horizontalOverflow = r.left < box.left - 0.6 || r.right > box.right + 0.6;
          if (!horizontalOverflow) continue;
          const base = parseFloat(el.dataset.size);
          const min = parseFloat(el.dataset.minScale || '1');
          const cur = parseFloat(el.style.fontSize);
          const next = Math.max(base * min, cur - 0.25);
          if (next < cur - 0.01) {
            el.style.fontSize = next + 'px';
            changed = true;
          }
        }
        if (!changed) break;
      }
      const issues = [];
      for (const el of texts) {
        if (overflowOf(el)) {
          el.dataset.overflow = '1';
          issues.push(el.textContent + ' @' + el.dataset.size + 'px');
        }
      }
      document.body.dataset.layoutIssues = String(issues.length);
      document.body.dataset.layoutDetails = issues.join(' || ');
      document.title = String(document.body.scrollHeight) + '|' + issues.length;
    }

    window.addEventListener('load', fitPreview);
  </script>
</body>
</html>`;

await writeFile(join(here, 'preview.html'), html);
console.log(`Wrote ${join(here, 'preview.html')} (${cards.length} home cards + ${lockItems.length} lock items)`);
