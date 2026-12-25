/**
 * Vercel Token Pass usage widget for Egern
 *
 * Shows the 5-hour window and monthly allowance of a Vercel Token Pass as
 * used percentages + progress bars. Token Pass Plus has no 5-hour window and
 * shows the monthly allowance only. When there is no active Token Pass, the
 * card shows the AI Gateway credit balance instead.
 *
 * Required env:
 *   VERCEL_AI_GATEWAY_API_KEY   standard AI Gateway API key (not a
 *                               Token Pass-scoped key)
 *
 * Optional env:
 *   TOKEN_PASS_MODEL            selected model for equivalent-USD display;
 *                               empty or 不折算 shows the raw pass amounts
 *   REFRESH_MINUTES             default 15, clamped to 15...240
 *   VERCEL_CREDITS_URL          override the credits endpoint
 *
 * The widget intentionally sets no navigation URL on its root or children:
 * tapping it opens Egern (which re-runs the widget script to refresh data)
 * instead of jumping to a web console.
 */

const DEFAULT_CREDITS_URL = 'https://ai-gateway.vercel.sh/v1/credits';

const CACHE_KEY = 'vercel_token_pass_snapshot_v2';
const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const ENV_KEY = 'VERCEL_AI_GATEWAY_API_KEY';
const ENV_MODEL = 'TOKEN_PASS_MODEL';
const MODEL_OFF_LABEL = '不折算';
const DEFAULT_REFRESH_MINUTES = 15;
const MIN_REFRESH_MINUTES = 15;
const MAX_REFRESH_MINUTES = 240;

// Full-month list-price allowance covered by Token Pass ($5) for each featured
// model. Token Pass Plus ($20) covers twice as much. Keep this list in sync
// with the TOKEN_PASS_MODEL picker options in the module YAML.
//
// DeepSeek has one fixed allowance here: Vercel bills ALL DeepSeek requests on
// Token Pass at DeepSeek's flat off-peak list price 24/7, which is equivalent
// to $50/month on Token Pass and $100 on Plus. The old tier-suffixed names are
// kept only as hidden aliases so existing module configs keep resolving.
//
// `short` is used in the narrow systemSmall card so the model footnote fits
// cleanly without ellipsis.
const MODELS = [
  { id: 'zai/glm-5.3', name: 'GLM 5.3', short: 'GLM 5.3', equivalent: 100 },
  { id: 'zai/glm-5.4', name: 'GLM 5.4', short: 'GLM 5.4', equivalent: 75 },
  { id: 'zai/glm-5.3-flash', name: 'GLM 5.3 Flash', short: 'GLM 5.3 Flash', equivalent: 25 },
  { id: 'moonshotai/kimi-k3', name: 'Kimi K3', short: 'Kimi K3', equivalent: 25 },
  { id: 'moonshotai/kimi-k3.1-pro', name: 'Kimi K3.1 Pro', short: 'Kimi K3.1 Pro', equivalent: 25 },
  { id: 'deepseek/deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', short: 'DeepSeek', equivalent: 50, aliases: ['DeepSeek V4.1 Flash（闲时）', 'DeepSeek V4.1 Flash（峰时）'] },
  { id: 'deepseek/deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1017', short: 'DeepSeek 1017', equivalent: 50, aliases: ['DeepSeek V4.1 Flash 1017（闲时）', 'DeepSeek V4.1 Flash 1017（峰时）'] },
  { id: 'deepseek/deepseek-v4.1-flash-1214', name: 'DeepSeek V4.1 Flash 1214', short: 'DeepSeek 1214', equivalent: 50, aliases: ['DeepSeek V4.1 Flash 1214（闲时）', 'DeepSeek V4.1 Flash 1214（峰时）'] },
  { id: 'amazon/ergo-1.0', name: 'Amazon Ergo 1.0', short: 'Ergo 1.0', equivalent: 25 },
];

const COLOR = {
  bgTop: { light: '#FFFFFF', dark: '#0B1016' },
  bgBottom: { light: '#F1F5FB', dark: '#121B25' },
  ink: { light: '#0B1523', dark: '#F2F7FD' },
  muted: { light: '#66758A', dark: '#93A4B8' },
  faint: { light: '#93A1B3', dark: '#64748B' },
  track: { light: '#DCE6F2', dark: '#263547' },
  border: { light: '#E4EAF2', dark: '#243140' },
  accent: { light: '#2563EB', dark: '#7DB4FF' },
  accentSoft: { light: '#EAF1FF', dark: '#15263D' },
  ok: { light: '#0E9F6E', dark: '#3DDC97' },
  warn: { light: '#B45309', dark: '#FBBF24' },
  danger: { light: '#DC2626', dark: '#FB7185' },
  max: { light: '#BE123C', dark: '#FF7A90' },
};

const ERROR_META = {
  missing_key: {
    icon: 'key.fill',
    title: '需要 API Key',
    message: '在模块 Env 添加 Vercel AI Gateway API Key，保存后自动读取额度。',
    shortMessage: '在模块 Env 填好 Key 后自动读取。',
    hint: ENV_KEY,
  },
  auth: {
    icon: 'lock.fill',
    title: 'Key 无效',
    message: 'Key 未被接受，请重新复制 AI Gateway 的标准 API Key。',
    shortMessage: 'Key 未被接受，请重新复制。',
  },
  forbidden: {
    icon: 'lock.fill',
    title: '无权读取',
    message: '这个 Key 无法读取额度。若使用 Token Pass 专属 Key，请换成标准 AI Gateway API Key。',
    shortMessage: '请换标准 AI Gateway Key。',
  },
  network: {
    icon: 'wifi.exclamationmark',
    title: '连接失败',
    message: '检查网络或代理后，等待下一次自动刷新。',
    shortMessage: '检查网络或代理后重试。',
  },
  server: {
    icon: 'wifi.exclamationmark',
    title: '服务不可用',
    message: 'Vercel 服务暂时异常，稍后会自动重试。',
    shortMessage: '服务暂时异常，稍后重试。',
  },
  bad_shape: {
    icon: 'wrench.and.screwdriver.fill',
    title: '接口已变化',
    message: '额度接口返回了未知格式，请更新这个脚本。',
    shortMessage: '接口格式变化，请更新脚本。',
  },
  rate_limited: {
    icon: 'hourglass.fill',
    title: '查询太频繁',
    message: '请求被限流，等待下一次自动刷新即可。',
    shortMessage: '查询被限流，稍后自动重试。',
  },
  not_found: {
    icon: 'questionmark.circle.fill',
    title: '接口不可用',
    message: '没有找到额度接口，Vercel 可能调整了地址。',
    shortMessage: '额度接口地址可能已变化。',
  },
  http: {
    icon: 'exclamationmark.triangle.fill',
    title: '请求失败',
    message: 'Vercel 返回了异常状态，稍后会自动重试。',
    shortMessage: '请求异常，稍后自动重试。',
  },
};

export default async function (ctx) {
  try {
    return await renderWidget(ctx);
  } catch (error) {
    // 任何未预料的异常都渲染成可见卡片，避免 Egern 只显示一块空白。
    return renderFatal(ctx && ctx.widgetFamily, error);
  }
}

async function renderWidget(ctx) {
  const env = ctx.env || {};
  const family = ctx.widgetFamily || 'systemMedium';
  const key = String(env.VERCEL_AI_GATEWAY_API_KEY || '').trim();
  const refreshMinutes = clamp(
    parseInt(env.REFRESH_MINUTES, 10) || DEFAULT_REFRESH_MINUTES,
    MIN_REFRESH_MINUTES,
    MAX_REFRESH_MINUTES
  );
  const now = Date.now();
  const refreshAfter = new Date(now + refreshMinutes * 60000).toISOString();
  const model = resolveModel(env[ENV_MODEL]);
  const snapshot = await loadSnapshot(ctx, key, env);

  if (!snapshot.usage) {
    return renderError(family, snapshot.error || 'http', refreshAfter);
  }

  if (family === 'accessoryInline') {
    return renderAccessoryInline(snapshot, model);
  }
  if (family === 'accessoryCircular') {
    return renderAccessoryCircular(snapshot, model);
  }
  if (family === 'accessoryRectangular') {
    return renderAccessoryRectangular(snapshot, model);
  }

  return renderHomeWidget(family, snapshot, refreshAfter, model);
}

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

async function loadSnapshot(ctx, key, env) {
  if (!key) {
    return { error: 'missing_key' };
  }

  const override = String(env.VERCEL_CREDITS_URL || '').trim();
  const url = override || DEFAULT_CREDITS_URL;
  const result = await requestUsage(ctx, url, key);

  if (result.usage) {
    writeCache(ctx, result);
    return result;
  }

  if (
    result.error === 'network' ||
    result.error === 'server' ||
    result.error === 'bad_shape' ||
    result.error === 'rate_limited'
  ) {
    const cached = readCache(ctx);
    if (cached && cached.usage) {
      return {
        usage: cached.usage,
        fetchedAt: cached.fetchedAt,
        stale: true,
        error: result.error,
      };
    }
  }

  return result;
}

async function requestUsage(ctx, url, key) {
  let response = null;

  try {
    response = await ctx.http.get(url, {
      headers: {
        Authorization: 'Bearer ' + key,
        Accept: 'application/json',
      },
      timeout: 8000,
    });
  } catch (error) {
    return { error: 'network' };
  }

  let body = null;
  try {
    body = await response.json();
  } catch (error) {
    body = null;
  }

  const status = Number(response.status) || 0;

  if (status === 401) return { error: 'auth' };
  if (status === 403) return { error: 'forbidden' };
  if (status === 404) return { error: 'not_found' };
  if (status === 429) return { error: 'rate_limited' };
  if (status >= 500) return { error: 'server' };

  if (status >= 200 && status < 300) {
    const usage = parseCredits(body);
    return usage ? { usage: usage, fetchedAt: Date.now() } : { error: 'bad_shape' };
  }

  if (status === 0) {
    const usage = parseCredits(body);
    return usage ? { usage: usage, fetchedAt: Date.now() } : { error: 'http', status: status };
  }

  return { error: 'http', status: status };
}

/**
 * Turns /v1/credits into a render-friendly snapshot.
 *
 * Returns null when the payload is unusable so callers can treat it as
 * "bad_shape", and { noPass: true, ... } when the team has no active pass.
 */
function parseCredits(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return null;
  }

  const balance = parseAmount(body.balance);
  const usableBalance = balance !== null && balance >= 0 ? balance : null;
  const pass = body.token_pass;

  if (pass === null || pass === undefined) {
    if (pass === undefined && usableBalance === null) {
      return null;
    }
    return { noPass: true, plan: null, tiers: [], balance: usableBalance, warning: null };
  }

  if (typeof pass !== 'object' || Array.isArray(pass)) {
    return null;
  }

  const granted = parseAmount(pass.granted);
  const remaining = parseAmount(pass.remaining);
  const totalUsed = parseAmount(body.total_used);
  const usableTotalUsed = totalUsed !== null && totalUsed >= 0 ? totalUsed : null;
  const resetsAt = parseIsoTime(pass.resets_at);
  const rawWindow = pass.window && typeof pass.window === 'object' && !Array.isArray(pass.window) ? pass.window : null;
  let rawWindowUsed = null;
  if (rawWindow) {
    const parsedWindowUsed = parseAmount(rawWindow.used);
    if (parsedWindowUsed !== null && parsedWindowUsed >= 0) {
      rawWindowUsed = parsedWindowUsed;
    }
  }

  const tiers = [];
  let monthly = null;
  let warning = null;

  if (granted !== null && granted > 0 && remaining !== null) {
    // Official /v1/credits docs: `token_pass.remaining` is the remaining
    // monthly pass credit, so monthly usage is `granted - remaining`. Vercel's
    // dashboard, Vercel Labs fx, and other Token Pass clients all settle the
    // monthly ledger from granted/remaining. `total_used` is documented as
    // lifetime credits used, not the monthly source.
    const spentFromRemaining = Math.min(Math.max(granted - remaining, 0), granted);
    const spentFromTotal = usableTotalUsed !== null && usableTotalUsed > 0
      ? Math.min(usableTotalUsed, granted)
      : null;

    // Anomaly fallback: some live payloads report remaining as
    // `granted - window.used` (remaining mirrors only the active 5-hour
    // window) while `total_used` already matches the dashboard's monthly
    // percentage. Only when that exact inconsistency is observed, fall back
    // to total_used; normal responses always stay on granted - remaining.
    const remainingTracksWindow = rawWindowUsed !== null
      && rawWindowUsed > 0
      && Math.abs(spentFromRemaining - rawWindowUsed) <= 1e-6 * Math.max(1, rawWindowUsed)
      && spentFromTotal !== null
      && spentFromTotal > spentFromRemaining;
    const spent = remainingTracksWindow ? spentFromTotal : spentFromRemaining;
    monthly = {
      key: 'monthly',
      label: '每月',
      short: '月',
      percent: clampPercent((spent / granted) * 100),
      resetsAt: resetsAt,
      granted: granted,
      remaining: Math.max(granted - spent, 0),
      used: spent,
    };
  } else if (remaining !== null) {
    // Older responses only returned `remaining`; show the amount, no bar.
    monthly = {
      key: 'monthly',
      label: '每月',
      short: '月',
      percent: null,
      resetsAt: resetsAt,
      granted: null,
      remaining: remaining,
    };
  }

  const monthlyExhausted = remaining !== null && (remaining <= 0 || (monthly !== null && monthly.used >= monthly.granted));

  if (rawWindow) {
    const limit = parseAmount(rawWindow.limit);
    const used = parseAmount(rawWindow.used);

    // A window object that cannot be parsed means the API changed; fail the
    // whole payload so the cache fallback (or an error card) can step in.
    if (limit === null || limit <= 0 || used === null || used < 0) {
      return null;
    }

    // Once the monthly allowance is used up the 5-hour window is irrelevant.
    if (!monthlyExhausted) {
      const startedAt = parseIsoTime(rawWindow.started_at);
      const windowReset = parseIsoTime(rawWindow.resets_at);
      const idle = used === 0 && !startedAt && !windowReset;

      tiers.push({
        key: 'fiveHour',
        label: '5 小时',
        short: '5时',
        percent: idle ? 0 : clampPercent((used / limit) * 100),
        resetsAt: idle ? null : windowReset,
        idle: idle,
        limit: limit,
        used: used,
      });
    }
  }

  if (monthly) {
    tiers.push(monthly);
  } else if (tiers.length > 0) {
    warning = 'monthly_missing';
  }

  if (tiers.length === 0) {
    return null;
  }

  // Token Pass Plus never has a 5-hour window. A Token Pass always returns a
  // window object (idle or active), so the absence of the window identifies
  // Plus even when its first-period allowance is prorated below $15.
  const hasWindow = rawWindow !== null;
  const plan = !hasWindow && granted !== null && granted > 0 ? 'Token Pass Plus' : 'Token Pass';

  return {
    noPass: false,
    plan: plan,
    tiers: tiers,
    balance: usableBalance,
    warning: warning,
  };
}

function parseAmount(value) {
  if (typeof value === 'number') {
    return isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const raw = value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) {
    return null;
  }
  const amount = Number(raw);
  return isFinite(amount) ? amount : null;
}

function parseIsoTime(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const time = Date.parse(value);
  if (!isFinite(time)) {
    return null;
  }
  return new Date(time).toISOString();
}

function clampPercent(value) {
  if (!isFinite(value)) return 0;
  return clamp(value, 0, 100);
}

function readCache(ctx) {
  try {
    if (!ctx.storage || typeof ctx.storage.getJSON !== 'function') return null;
    const cached = ctx.storage.getJSON(CACHE_KEY);
    if (!cached || !cached.usage || typeof cached.usage !== 'object') return null;
    if (!Array.isArray(cached.usage.tiers)) return null;
    const fetchedAt = Number(cached.fetchedAt);
    if (!isFinite(fetchedAt) || Date.now() - fetchedAt > CACHE_MAX_AGE) return null;
    return { usage: cached.usage, fetchedAt: fetchedAt };
  } catch (error) {
    return null;
  }
}

function writeCache(ctx, snapshot) {
  try {
    if (!ctx.storage || typeof ctx.storage.setJSON !== 'function') return;
    ctx.storage.setJSON(CACHE_KEY, {
      usage: snapshot.usage,
      fetchedAt: snapshot.fetchedAt,
    });
  } catch (error) {
    // A cache failure should never break the widget.
  }
}

/* ------------------------------------------------------------------ */
/* Main widget                                                         */
/* ------------------------------------------------------------------ */

function renderHomeWidget(family, snapshot, refreshAfter, model) {
  if (snapshot.usage.noPass) {
    return renderNoPass(family, snapshot, refreshAfter);
  }

  const small = family === 'systemSmall';
  const usage = snapshot.usage;
  const rows = [];
  // Two rows plus a model footnote are tight in the medium card; reclaim a
  // little vertical space there so the default (no model) layout stays intact.
  const denseModelRows = !!model && !small && usage.tiers.length > 1;

  for (let i = 0; i < usage.tiers.length; i++) {
    rows.push(renderTierRow(usage.tiers[i], small, usage, model));
  }

  const children = [
    { type: 'spacer', flex: 1 },
    renderHeader(snapshot, small),
    fixedSpacer(small ? 8 : denseModelRows ? 7 : 11),
    {
      type: 'stack',
      direction: 'column',
      alignItems: 'start',
      gap: denseModelRows ? 8 : 12,
      children: rows,
    },
  ];

  if (usage.warning) {
    children.push(fixedSpacer(small ? 7 : 8));
    children.push(text(warningText(usage.warning, small), small ? 8.5 : 9.5, 'medium', COLOR.warn, 1));
  } else if (isPlus(usage)) {
    children.push(fixedSpacer(8));
    children.push(
      text(
        small ? '无 5 小时限制' : 'Token Pass Plus 不含 5 小时限制',
        small ? 9 : 9.5,
        'regular',
        COLOR.faint,
        1
      )
    );
  }
  const modelNote = model ? modelFootnote(model, small) : '';
  if (modelNote) {
    const hasOtherNote = !!(usage.warning || isPlus(usage));
    // Leave a clear visual break between the amounts above and the model
    // footnote, while keeping dense medium cards inside their fixed height.
    children.push(fixedSpacer(hasOtherNote ? (small ? 5 : 6) : small ? 10 : 8));
    children.push(text(modelNote, small ? 8.5 : 9, 'medium', COLOR.muted, 1, undefined, undefined, small ? 0.7 : 0.85));
  }
  children.push({ type: 'spacer', flex: 1 });

  return {
    type: 'widget',
    padding: 0,
    refreshAfter: refreshAfter,
    children: [
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'start',
        flex: 1,
        padding: small ? 12 : 14,
        borderRadius: 'auto',
        borderWidth: 1,
        borderColor: COLOR.border,
        backgroundGradient: {
          type: 'linear',
          colors: [COLOR.bgTop, COLOR.bgBottom],
          startPoint: { x: 0, y: 0 },
          endPoint: { x: 1, y: 1 },
        },
        children: children,
      },
    ],
  };
}

function renderHeader(snapshot, small) {
  const stale = !!snapshot.stale;
  const usage = snapshot.usage;
  const tone = stale ? 'warn' : worstTone(usage);
  const rightChildren = [];

  if (!small && isPlus(usage)) {
    rightChildren.push({
      type: 'stack',
      direction: 'row',
      padding: [2, 4, 2, 4],
      borderRadius: 4,
      backgroundColor: COLOR.accentSoft,
      alignItems: 'center',
      children: [text('PLUS', 7.5, 'bold', COLOR.accent, 1, 'Menlo')],
    });
  }

  if (stale) {
    rightChildren.push({
      type: 'image',
      src: 'sf-symbol:exclamationmark.triangle.fill',
      width: small ? 9 : 10,
      height: small ? 9 : 10,
      color: COLOR.warn,
    });
    rightChildren.push(text('缓存', 9, 'medium', COLOR.warn));
  } else {
    rightChildren.push({
      type: 'stack',
      direction: 'row',
      width: small ? 5 : 6,
      height: small ? 5 : 6,
      borderRadius: small ? 2.5 : 3,
      backgroundColor: toneColor(tone),
      children: [],
    });
  }

  const fetchedAt = Number(snapshot.fetchedAt);
  if (!small && isFinite(fetchedAt)) {
    rightChildren.push({
      type: 'date',
      date: new Date(fetchedAt).toISOString(),
      format: 'relative',
      font: { size: 10, weight: 'medium' },
      textColor: stale ? COLOR.warn : COLOR.muted,
      maxLines: 1,
      minScale: 0.8,
    });
  }

  const children = [
    iconTile('triangle.fill', COLOR.ink, small ? 20 : 24, small ? 6 : 7, small ? 11 : 13),
    fixedSpacer(small ? 3 : 4),
    text(small ? 'Token Pass' : 'Vercel', small ? 13 : 15, 'bold', COLOR.ink, 1),
  ];

  if (small) {
    if (isPlus(usage)) {
      children.push(fixedSpacer(3));
      children.push({
        type: 'stack',
        direction: 'row',
        padding: [2, 3, 2, 3],
        borderRadius: 4,
        backgroundColor: COLOR.accentSoft,
        alignItems: 'center',
        children: [text('PLUS', 7, 'bold', COLOR.accent, 1, 'Menlo')],
      });
    }
  } else {
    children.push(fixedSpacer(3));
    children.push(text('Token Pass', 15, 'bold', COLOR.accent, 1));
  }

  children.push({ type: 'spacer' });
  children.push({
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: small ? 3 : 4,
    children: rightChildren,
  });

  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 4,
    children: children,
  };
}

function renderTierRow(tier, small, usage, model) {
  const legacy = tier.percent === null || tier.percent === undefined;
  const tone = toneOf(tier);
  const color = toneColor(tone);
  const percent = legacy ? 0 : tier.percent;
  const topChildren = [
    text(tier.label, small ? 11.5 : 12.5, 'semibold', COLOR.ink, 1),
    { type: 'spacer' },
  ];

  if (!small) {
    topChildren.push(text(resetPhrase(tier), 10.5, 'regular', resetColor(tone), 1));
    topChildren.push(fixedSpacer(2));
  }

  if (legacy) {
    topChildren.push(
      text(
        formatMoney(Math.max(convertAmount(tier.remaining, usage, model), 0)) + ' 剩余',
        small ? 11 : 11.5,
        'bold',
        COLOR.muted,
        1,
        'Menlo'
      )
    );
  } else {
    topChildren.push(text('已用', small ? 9 : 9.5, 'regular', COLOR.faint, 1));
    topChildren.push(fixedSpacer(1));
    topChildren.push(text(formatPercent(tier), small ? 11.5 : 12.5, 'bold', color, 1, 'Menlo'));
  }

  const children = [
    {
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: 4,
      children: topChildren,
    },
  ];

  if (!legacy) {
    children.push(progressBar(percent, color, small ? 4 : 5));
  }

  if (small) {
    const reset = resetShortPhrase(tier);
    const left = amountLeft(tier, legacy, usage, model, true);
    children.push({
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: 4,
      children: [
        text(left, 8, 'medium', COLOR.faint, 1, legacy ? undefined : 'Menlo', undefined, 0.72),
        { type: 'spacer' },
        text(reset, 8, 'regular', resetColor(tone), 1, undefined, undefined, 0.8),
      ],
    });
  } else {
    const right = amountRight(tier, legacy, usage, model);
    const subChildren = [
      text(amountLeft(tier, legacy, usage, model, false), 9, 'medium', COLOR.faint, 1, legacy ? undefined : 'Menlo', undefined, 0.85),
    ];
    if (right) {
      subChildren.push({ type: 'spacer' });
      subChildren.push(
        text(
          right,
          9,
          'medium',
          (tier.key === 'fiveHour' ? tier.limit - tier.used : tier.remaining) <= 0
            ? resetColor(tone)
            : COLOR.faint,
          1,
          'Menlo',
          undefined,
          0.85
        )
      );
    }
    children.push({
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: 4,
      children: subChildren,
    });
  }

  return {
    type: 'stack',
    direction: 'column',
    alignItems: 'start',
    gap: 4,
    children: children,
  };
}

function amountLeft(tier, legacy, usage, model, compact) {
  if (legacy) {
    return compact ? '未提供总额度' : '接口未返回总额度';
  }
  if (tier.key === 'fiveHour') {
    const used = formatMoney(convertAmount(tier.used, usage, model));
    const limit = formatMoney(convertAmount(tier.limit, usage, model));
    return compact ? used + '/' + limit : used + ' / ' + limit;
  }
  if (tier.granted !== null && tier.granted !== undefined) {
    const spent = typeof tier.used === 'number' && isFinite(tier.used)
      ? Math.min(Math.max(tier.used, 0), tier.granted)
      : Math.min(Math.max(tier.granted - tier.remaining, 0), tier.granted);
    const used = formatMoney(convertAmount(spent, usage, model));
    const granted = formatMoney(convertAmount(tier.granted, usage, model));
    return compact ? used + '/' + granted : used + ' / ' + granted;
  }
  return formatMoney(Math.max(convertAmount(tier.remaining, usage, model), 0)) + ' 剩余';
}

function amountRight(tier, legacy, usage, model) {
  if (legacy) return '';
  const remaining = tier.key === 'fiveHour' ? tier.limit - tier.used : tier.remaining;
  if (remaining <= 0) {
    return '已用尽';
  }
  return formatMoney(Math.max(convertAmount(remaining, usage, model), 0)) + ' 剩余';
}

function modelFootnote(model, small) {
  if (small) {
    return '按 ' + (model.short || model.name) + ' 折算';
  }
  return '按 ' + model.name + ' 等值折算';
}

function warningText(warning, small) {
  if (warning === 'monthly_missing') {
    return small ? '月度余额不可读' : '月度 Token Pass 余额不可读，仅显示 5 小时窗口';
  }
  return small ? '数据不完整' : '接口返回的数据不完整';
}

/* ------------------------------------------------------------------ */
/* No active Token Pass                                                */
/* ------------------------------------------------------------------ */

function renderNoPass(family, snapshot, refreshAfter) {
  const small = family === 'systemSmall';
  const balance = snapshot.usage.balance;
  const hasBalance = balance !== null && balance !== undefined && isFinite(balance);
  const children = [renderHeader(snapshot, small)];

  if (small) {
    children.push({ type: 'spacer', flex: 1 });
    children.push({
      type: 'stack',
      direction: 'column',
      alignItems: 'center',
      gap: 0,
      children: [
        iconTile('creditcard.fill', COLOR.accent, 30, 9, 14),
        fixedSpacer(7),
        text('未开通 Token Pass', 12.5, 'bold', COLOR.ink, 1),
        fixedSpacer(3),
        text('当前没有生效中的订阅', 9, 'regular', COLOR.muted, 1),
      ],
    });
    if (hasBalance) {
      children.push(fixedSpacer(7));
      children.push(balancePill(balance, true));
    }
    children.push({ type: 'spacer', flex: 1 });
    children.push(text('点按刷新数据', 8, 'regular', COLOR.faint, 1, undefined, undefined, 0.8));
  } else {
    children.push({ type: 'spacer', flex: 1 });
    const info = [
      text('没有生效中的 Token Pass', 13.5, 'bold', COLOR.ink, 1),
      fixedSpacer(3),
      text('当前账号未订阅，或订阅已到期。', 10, 'regular', COLOR.muted, 2),
    ];
    if (hasBalance) {
      info.push(fixedSpacer(7));
      info.push(balancePill(balance, false));
    }
    children.push({
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: 11,
      children: [
        iconTile('creditcard.fill', COLOR.accent, 36, 10, 18),
        {
          type: 'stack',
          direction: 'column',
          alignItems: 'start',
          gap: 0,
          children: info,
        },
      ],
    });
    children.push({ type: 'spacer', flex: 1 });
    children.push(text('点按刷新数据', 8.5, 'regular', COLOR.faint, 1, undefined, undefined, 0.8));
  }

  return {
    type: 'widget',
    padding: 0,
    refreshAfter: refreshAfter,
    children: [
      {
        type: 'stack',
        direction: 'column',
        alignItems: small ? 'center' : 'start',
        flex: 1,
        padding: small ? 12 : 14,
        borderRadius: 'auto',
        borderWidth: 1,
        borderColor: COLOR.border,
        backgroundGradient: {
          type: 'linear',
          colors: [COLOR.bgTop, COLOR.bgBottom],
          startPoint: { x: 0, y: 0 },
          endPoint: { x: 1, y: 1 },
        },
        children: children,
      },
    ],
  };
}

function balancePill(balance, compact) {
  return {
    type: 'stack',
    direction: 'row',
    padding: compact ? [3, 6, 3, 6] : [4, 8, 4, 8],
    borderRadius: compact ? 5 : 6,
    backgroundColor: COLOR.track,
    alignItems: 'center',
    children: [
      text('AI Gateway 余额', compact ? 8.5 : 9.5, 'regular', COLOR.muted, 1, undefined, undefined, 0.75),
      fixedSpacer(compact ? 4 : 6),
      text(formatMoney(balance), compact ? 10.5 : 11, 'bold', COLOR.ink, 1, 'Menlo', undefined, 0.72),
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Lock screen (bonus sizes)                                           */
/* ------------------------------------------------------------------ */

function renderAccessoryInline(snapshot, model) {
  const usage = snapshot.usage;
  let label = '';

  if (usage.noPass) {
    const balance = usage.balance;
    label =
      balance !== null && balance !== undefined
        ? '无 Token Pass · 余额 ' + formatMoney(balance)
        : 'Token Pass 未开通';
  } else {
    const values = [];
    for (let i = 0; i < usage.tiers.length; i++) {
      const tier = usage.tiers[i];
      values.push(
        tier.percent === null || tier.percent === undefined
          ? formatMoney(convertAmount(tier.remaining, usage, model))
          : formatLockPercent(tier)
      );
    }
    label = (isPlus(usage) ? 'Token Pass+ ' : 'Token Pass ') + values.join(' / ');
  }

  return {
    type: 'widget',
    padding: 0,
    children: [
      {
        type: 'text',
        text: label,
        font: { size: 12, weight: 'semibold' },
        maxLines: 1,
        minScale: 0.6,
      },
    ],
  };
}

function renderAccessoryCircular(snapshot, model) {
  const usage = snapshot.usage;

  if (usage.noPass) {
    const balance = usage.balance;
    const hasBalance = balance !== null && balance !== undefined && isFinite(balance);
    return circularStack(
      hasBalance
        ? [
            text('AI Gateway', 7.5, 'semibold', COLOR.muted, 1),
            text(formatMoney(balance), 13.5, 'bold', COLOR.ink, 1, 'Menlo'),
            text('无 Token Pass', 7.5, 'medium', COLOR.muted, 1),
          ]
        : [text('Token Pass', 7.5, 'semibold', COLOR.muted, 1), text('未开通', 11, 'bold', COLOR.ink, 1)]
    );
  }

  const peak = peakTier(usage);
  if (!peak) {
    const legacy = usage.tiers[0];
    return circularStack([
      text('Token Pass', 7.5, 'semibold', COLOR.muted, 1),
      text(
        formatMoney(Math.max(convertAmount(legacy.remaining, usage, model), 0)),
        12.5,
        'bold',
        COLOR.ink,
        1,
        'Menlo'
      ),
      text(legacy.label, 7.5, 'medium', COLOR.muted, 1),
    ]);
  }

  return circularStack([
    text(isPlus(usage) ? 'Token Pass+' : 'Token Pass', 7.5, 'semibold', COLOR.muted, 1),
    text(formatCircularPercent(peak.percent), 16, 'bold', toneColor(toneOf(peak)), 1, 'Menlo'),
    text(peak.label, 7.5, 'medium', COLOR.muted, 1),
  ]);
}

function circularStack(children) {
  return {
    type: 'widget',
    padding: 3,
    children: [
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'center',
        gap: 1,
        flex: 1,
        children: [{ type: 'spacer' }].concat(children, [{ type: 'spacer' }]),
      },
    ],
  };
}

function renderAccessoryRectangular(snapshot, model) {
  const usage = snapshot.usage;
  const rows = [];

  if (usage.noPass) {
    const balance = usage.balance;
    const hasBalance = balance !== null && balance !== undefined && isFinite(balance);
    rows.push(text('无生效中的 Token Pass', 10, 'semibold', COLOR.ink, 1));
    rows.push(
      text(
        hasBalance ? 'AI Gateway 余额 ' + formatMoney(balance) : '点按刷新数据',
        9,
        'regular',
        COLOR.muted,
        1,
        undefined,
        undefined,
        0.75
      )
    );
    return rectangularStack(rows);
  }

  for (let i = 0; i < usage.tiers.length; i++) {
    const tier = usage.tiers[i];
    const legacy = tier.percent === null || tier.percent === undefined;
    const rowChildren = [
      text(tier.label, 10, 'semibold', COLOR.ink, 1),
      legacy
        ? text(
            formatMoney(Math.max(convertAmount(tier.remaining, usage, model), 0)) + ' 剩',
            10,
            'bold',
            COLOR.muted,
            1,
            'Menlo'
          )
        : text(formatLockPercent(tier), 10, 'bold', toneColor(toneOf(tier)), 1, 'Menlo'),
      { type: 'spacer' },
      text(resetShortPhrase(tier), 9, 'regular', COLOR.muted, 1),
    ];
    rows.push({
      type: 'stack',
      direction: 'row',
      alignItems: 'center',
      gap: 4,
      children: rowChildren,
    });
  }

  if (isPlus(usage)) {
    rows.push(text('无 5 小时限制', 8.5, 'regular', COLOR.faint, 1));
  }

  return rectangularStack(rows);
}

function rectangularStack(rows) {
  return {
    type: 'widget',
    padding: 0,
    children: [
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'start',
        gap: 2,
        flex: 1,
        children: [{ type: 'spacer' }].concat(rows, [{ type: 'spacer' }]),
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Error widget                                                        */
/* ------------------------------------------------------------------ */

function renderFatal(family, error) {
  const raw = error && error.message ? error.message : error;
  const message = String(raw || 'Unknown error')
    .replace(/\s+/g, ' ')
    .slice(0, 160);

  if (family === 'accessoryInline') {
    return {
      type: 'widget',
      children: [text('Token Pass · 脚本错误', 12, 'semibold', '#B91C1C', 1, undefined, undefined, 0.65)],
    };
  }

  if (family === 'accessoryCircular') {
    return circularStack([text('ERR', 13, 'bold', '#B91C1C', 1)]);
  }

  if (family === 'accessoryRectangular') {
    return rectangularStack([
      text('Token Pass · 脚本错误', 10, 'semibold', '#B91C1C', 1),
      text(message, 9, 'regular', '#7F1D1D', 2, undefined, undefined, 0.8),
    ]);
  }

  const small = family === 'systemSmall';
  return {
    type: 'widget',
    padding: [12, 12],
    backgroundColor: '#FEF2F2',
    children: [
      text('Vercel Token Pass', 11, 'bold', '#9F1239', 1),
      fixedSpacer(4),
      text('脚本运行出错', 13, 'semibold', '#B91C1C', 1, undefined, undefined, 0.85),
      fixedSpacer(3),
      text(message, small ? 8.5 : 9, 'regular', '#7F1D1D', small ? 3 : 4, 'Menlo', undefined, 0.75),
    ],
  };
}

function renderError(family, errorKey, refreshAfter) {
  const meta = ERROR_META[errorKey] || ERROR_META.http;

  if (family === 'accessoryInline') {
    return {
      type: 'widget',
      children: [text('Token Pass · ' + meta.title, 12, 'semibold', undefined, 1, undefined, undefined, 0.65)],
    };
  }

  if (family === 'accessoryCircular') {
    return circularStack([
      text('Token Pass', 7.5, 'semibold', undefined, 1),
      text(meta.title, 11, 'bold', undefined, 1, undefined, undefined, 0.75),
    ]);
  }

  if (family === 'accessoryRectangular') {
    return rectangularStack([
      text('Token Pass · ' + meta.title, 10, 'semibold', undefined, 1, undefined, undefined, 0.8),
      text(meta.message, 9, 'regular', undefined, 2, undefined, undefined, 0.8),
    ]);
  }

  const small = family === 'systemSmall';
  const message = small ? meta.shortMessage || meta.message : meta.message;

  const body = [
    { type: 'spacer', flex: 1 },
    iconTile(meta.icon, COLOR.accent, small ? 30 : 36, small ? 9 : 10, small ? 14 : 18),
    fixedSpacer(small ? 6 : 10),
    text(meta.title, small ? 12 : 14, 'bold', COLOR.ink, 1, undefined, undefined, 0.85),
    fixedSpacer(3),
    text(message, small ? 9 : 10.5, 'regular', COLOR.muted, small ? 2 : 4, undefined, 'center', 0.85),
  ];

  if (meta.hint) {
    body.push(fixedSpacer(small ? 6 : 8));
    body.push({
      type: 'stack',
      direction: 'row',
      padding: [3, 6, 3, 6],
      borderRadius: 5,
      backgroundColor: COLOR.track,
      children: [text(meta.hint, small ? 7.5 : 8.5, 'semibold', COLOR.muted, 1, 'Menlo', undefined, 0.65)],
    });
  }

  body.push({ type: 'spacer', flex: 1 });
  body.push(text('点按刷新数据', small ? 8 : 8.5, 'regular', COLOR.faint, 1, undefined, undefined, 0.8));

  return {
    type: 'widget',
    padding: 0,
    refreshAfter: refreshAfter,
    children: [
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'center',
        flex: 1,
        padding: 12,
        borderRadius: 'auto',
        borderWidth: 1,
        borderColor: COLOR.border,
        backgroundGradient: {
          type: 'linear',
          colors: [COLOR.bgTop, COLOR.bgBottom],
          startPoint: { x: 0, y: 0 },
          endPoint: { x: 1, y: 1 },
        },
        children: [
          {
            type: 'stack',
            direction: 'row',
            alignItems: 'center',
            gap: 5,
            children: [
              {
                type: 'image',
                src: 'sf-symbol:triangle.fill',
                width: 11,
                height: 11,
                color: COLOR.ink,
              },
              text('Vercel Token Pass', 9.5, 'semibold', COLOR.muted, 1),
              { type: 'spacer' },
            ],
          },
        ].concat(body),
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function text(value, size, weight, color, maxLines, family, align, minScale) {
  const lines = maxLines || 1;
  const element = {
    type: 'text',
    text: String(value),
    font: { size: size, weight: weight },
    maxLines: lines,
    // Egern maps minScale onto SwiftUI's minimumScaleFactor, so single-line
    // copy shrinks inside the widget instead of being clipped on narrow cards.
    minScale: minScale !== undefined ? minScale : lines > 1 ? 0.9 : 0.78,
  };
  if (color) element.textColor = color;
  if (family) element.font.family = family;
  if (align) element.textAlign = align;
  return element;
}

function fixedSpacer(length) {
  return { type: 'spacer', length: length };
}

function iconTile(symbol, color, size, radius, iconSize) {
  const pad = (size - iconSize) / 2;
  return {
    type: 'stack',
    direction: 'row',
    width: size,
    height: size,
    borderRadius: radius,
    backgroundColor: COLOR.accentSoft,
    alignItems: 'center',
    children: [
      fixedSpacer(pad),
      {
        type: 'image',
        src: 'sf-symbol:' + symbol,
        width: iconSize,
        height: iconSize,
        color: color,
      },
      fixedSpacer(pad),
    ],
  };
}

function progressBar(percent, color, height) {
  const p = clamp(Number(percent) || 0, 0, 100);
  const children = [];

  if (p > 0) {
    children.push({
      type: 'stack',
      direction: 'row',
      flex: Math.max(p, 0.5),
      height: height,
      borderRadius: height / 2,
      backgroundColor: color,
      children: [],
    });
  }

  if (p < 100) {
    children.push({ type: 'spacer', flex: Math.max(100 - p, 0.5) });
  }

  return {
    type: 'stack',
    direction: 'row',
    height: height,
    borderRadius: height / 2,
    backgroundColor: COLOR.track,
    children: children,
  };
}

function isPlus(usage) {
  return !!(usage && usage.plan === 'Token Pass Plus');
}

function resolveModel(value) {
  const raw = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  if (!raw || raw === MODEL_OFF_LABEL || raw === 'off' || raw === 'none') return null;
  for (let i = 0; i < MODELS.length; i++) {
    const model = MODELS[i];
    const id = model.id.toLowerCase();
    if (raw === model.name.toLowerCase() || raw === id || raw === id.split('/').pop()) {
      return model;
    }
    if (model.aliases) {
      for (let j = 0; j < model.aliases.length; j++) {
        if (raw === String(model.aliases[j]).toLowerCase()) return model;
      }
    }
  }
  return null;
}

// Equivalent list-price USD per nominal allowance USD. Token Pass ($5) covers
// 20x its monthly fee on GLM 5.3, 10x on DeepSeek, 5x on Kimi/Ergo/GLM Flash;
// Plus ($20) covers twice the model allowance, i.e. exactly half the multiplier.
function conversionFactor(usage, model) {
  if (!model || !usage || usage.noPass) return 1;
  return model.equivalent * (isPlus(usage) ? 0.1 : 0.2);
}

function convertAmount(amount, usage, model) {
  if (amount === null || amount === undefined || !isFinite(amount)) return amount;
  const factor = conversionFactor(usage, model);
  return factor === 1 ? amount : amount * factor;
}

function toneOf(tier) {
  if (!tier || tier.percent === null || tier.percent === undefined) return 'muted';
  if (tier.percent >= 100) return 'max';
  if (tier.percent >= 90) return 'danger';
  if (tier.percent >= 70) return 'warn';
  return 'ok';
}

function worstTone(usage) {
  const order = { ok: 0, warn: 1, danger: 2, max: 3, muted: -1 };
  let worst = 'muted';
  const tiers = (usage && usage.tiers) || [];

  for (let i = 0; i < tiers.length; i++) {
    const tone = toneOf(tiers[i]);
    if (order[tone] > order[worst]) worst = tone;
  }
  return worst;
}

function peakTier(usage) {
  let peak = null;
  const tiers = (usage && usage.tiers) || [];

  for (let i = 0; i < tiers.length; i++) {
    const tier = tiers[i];
    if (tier.percent === null || tier.percent === undefined) continue;
    if (!peak || tier.percent > peak.percent) {
      peak = tier;
    }
  }
  return peak;
}

function toneColor(tone) {
  return COLOR[tone] || COLOR.muted;
}

function resetColor(tone) {
  return tone === 'max' ? COLOR.max : COLOR.muted;
}

function formatPercent(tier) {
  if (!tier) return '—';
  return formatPercentValue(tier.percent);
}

// Home widgets show one decimal, truncated rather than rounded (11.979% ->
// 11.9%, 99.99% -> 99.9%). Positive values below 0.1% use "<0.1%" so real
// usage never collapses to 0.0%.
function formatPercentValue(percent) {
  if (percent === null || percent === undefined || !isFinite(percent)) return '—';
  if (percent <= 0) return '0%';
  if (percent >= 100) return '100%';
  if (percent < 0.1) return '<0.1%';
  const truncated = Math.floor(percent * 10 + 1e-9) / 10;
  return truncated.toFixed(1) + '%';
}

// Lock screen widgets stay compact: whole percentages are truncated to an
// integer, while tiny sub-1% usage keeps decimals so it does not show 0%.
function formatLockPercent(tier) {
  if (!tier) return '—';
  return formatCircularPercent(tier.percent);
}

function formatCircularPercent(percent) {
  if (percent === null || percent === undefined || !isFinite(percent)) return '—';
  if (percent <= 0) return '0%';
  if (percent >= 100) return '100%';
  if (percent < 1) {
    if (percent < 0.01) return '<0.01%';
    const small = Math.round(percent * 100) / 100;
    return (small % 1 === 0 ? small.toFixed(0) : small.toFixed(2).replace(/0$/, '')) + '%';
  }
  return Math.floor(percent) + '%';
}

function formatMoney(amount) {
  if (amount === null || amount === undefined || !isFinite(amount)) return '—';
  return (amount < 0 ? '-$' : '$') + Math.abs(amount).toFixed(2);
}

function resetPhrase(tier) {
  if (tier.idle) return '空闲';
  if (!tier.resetsAt) return '重置时间未知';
  const target = Date.parse(tier.resetsAt);
  if (!isFinite(target)) return '重置时间未知';
  if (target - Date.now() <= 0) return '即将重置';
  return resetIn(tier.resetsAt) + '后重置';
}

function resetShortPhrase(tier) {
  if (tier.idle) return '空闲';
  if (!tier.resetsAt) return '--';
  const target = Date.parse(tier.resetsAt);
  if (!isFinite(target)) return '--';
  if (target - Date.now() <= 0) return '即将重置';
  return resetIn(tier.resetsAt, true) + '后重置';
}

function resetIn(iso, short) {
  const target = Date.parse(iso);
  const minutes = Math.max(1, Math.floor((target - Date.now()) / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;

  if (short) {
    if (days > 0) return days + 'd' + hours + 'h';
    if (hours > 0) return hours + 'h' + mins + 'm';
    return mins + 'm';
  }

  if (days > 0) return days + '天' + hours + '小时';
  if (hours > 0) return hours + '小时' + mins + '分';
  return mins + '分钟';
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
