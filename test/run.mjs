import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = join(here, '..', 'vercel-token-pass-usage.js');
const source = await readFile(sourcePath, 'utf8');
const yamlSource = await readFile(join(here, '..', 'vercel-token-pass.module.yaml'), 'utf8');

const runnable = source.replace('export default async function', 'async function __widget');
const widget = new Function(runnable + '\nreturn __widget;')();

const now = Date.now();
const iso = (ms) => new Date(now + ms).toISOString();

const CACHE_KEY = 'vercel_token_pass_snapshot_v2';
const CREDITS_URL = 'https://ai-gateway.vercel.sh/v1/credits';

function windowFixture(overrides = {}) {
  return {
    limit: '1.00',
    used: '0.25',
    started_at: iso(-2 * 3600e3),
    resets_at: iso(3 * 3600e3 + 10 * 60e3),
    ...overrides,
  };
}

function passBody(overrides = {}) {
  const tokenPass = {
    granted: '5.00',
    remaining: '3.75',
    resets_at: iso(18 * 86400e3),
    window: windowFixture(),
    ...overrides.pass,
  };
  const granted = Number(tokenPass.granted);
  const remaining = Number(tokenPass.remaining);
  const derivedTotal =
    tokenPass.granted !== null &&
    tokenPass.remaining !== null &&
    Number.isFinite(granted) &&
    Number.isFinite(remaining)
      ? String(Math.max(0, granted - remaining))
      : '0.00';
  return {
    balance: '38.57',
    total_used: derivedTotal,
    token_pass: tokenPass,
    ...(overrides.top || {}),
  };
}

function plusBody() {
  return {
    balance: '38.57',
    total_used: '7.50',
    token_pass: {
      granted: '20.00',
      remaining: '12.50',
      resets_at: iso(12 * 86400e3),
      window: null,
    },
  };
}

function createCtx({ family = 'systemMedium', env = {}, response, cache = null, omitFamily = false } = {}) {
  const storage = new Map();
  if (cache) storage.set(CACHE_KEY, cache);

  const ctx = {
    env: { VERCEL_AI_GATEWAY_API_KEY: 'sk-test-key', ...env },
    storage: {
      getJSON(key) {
        return storage.has(key) ? storage.get(key) : null;
      },
      setJSON(key, value) {
        storage.set(key, value);
      },
    },
    http: {
      async get(url, options) {
        if (typeof response === 'function') return response(url, options);
        return response;
      },
    },
    _storage: storage,
  };
  if (!omitFamily) ctx.widgetFamily = family;
  return ctx;
}

function response(status, body) {
  return {
    status,
    async json() {
      return body;
    },
  };
}

function brokenJsonResponse(status = 200) {
  return {
    status,
    async json() {
      throw new SyntaxError('Unexpected token < in JSON');
    },
  };
}

const allowedTypes = new Set(['widget', 'stack', 'text', 'image', 'spacer', 'date']);
const badText = /NaN|Infinity|\[object |\$undefined/;

function validateColor(value, path) {
  if (value === undefined) return;
  if (typeof value === 'string') {
    if (!/^#[0-9a-fA-F]{3,8}$/.test(value)) throw new Error(`${path}: bad color ${value}`);
    return;
  }
  if (!value || typeof value !== 'object' || !value.light || !value.dark) {
    throw new Error(`${path}: bad color object`);
  }
}

function validate(node, path = 'root', family = '') {
  if (!node || typeof node !== 'object' || Array.isArray(node)) {
    throw new Error(`${path}: expected an object`);
  }
  if (!allowedTypes.has(node.type)) {
    throw new Error(`${path}: bad type ${JSON.stringify(node.type)}`);
  }
  for (const [key, value] of Object.entries(node)) {
    if (value === undefined) throw new Error(`${path}.${key}: undefined`);
  }
  if (node.type === 'text') {
    if (typeof node.text !== 'string' || node.text.length === 0) {
      throw new Error(`${path}: text must be a non-empty string`);
    }
    if (badText.test(node.text) || node.text === 'undefined') {
      throw new Error(`${path}: suspicious text ${JSON.stringify(node.text)}`);
    }
    if (!node.font || typeof node.font.size === 'undefined') {
      throw new Error(`${path}: text missing font.size`);
    }
    if (!(Number.isFinite(node.minScale) && node.minScale > 0 && node.minScale <= 1)) {
      throw new Error(`${path}: text missing valid minScale`);
    }
    validateColor(node.textColor, `${path}.textColor`);
  }
  if (node.url !== undefined) {
    throw new Error(`${path}: widget must not carry a tap url (${node.url})`);
  }
  if (node.type === 'image' && (typeof node.src !== 'string' || !node.src)) {
    throw new Error(`${path}: image missing src`);
  }
  if (node.type === 'image') validateColor(node.color, `${path}.color`);
  if (node.type === 'date' && (typeof node.date !== 'string' || Number.isNaN(Date.parse(node.date)))) {
    throw new Error(`${path}: date missing / invalid`);
  }
  if (node.type === 'stack') {
    if (node.width !== undefined && !Number.isFinite(node.width)) throw new Error(`${path}.width: not a number`);
    if (node.height !== undefined && !Number.isFinite(node.height)) throw new Error(`${path}.height: not a number`);
    if (node.padding !== undefined) {
      const p = Array.isArray(node.padding) ? node.padding : [node.padding];
      if (!p.every((n) => Number.isFinite(n) && n >= 0)) throw new Error(`${path}.padding: invalid`);
    }
    validateColor(node.backgroundColor, `${path}.backgroundColor`);
    validateColor(node.borderColor, `${path}.borderColor`);
    if (node.backgroundGradient && node.backgroundGradient.type !== 'linear') {
      throw new Error(`${path}.backgroundGradient: only linear supported`);
    }
    if (node.flex !== undefined && !(Number.isFinite(node.flex) && node.flex > 0)) {
      throw new Error(`${path}.flex: must be positive`);
    }
  }
  if (node.type === 'spacer' && node.length !== undefined && !Number.isFinite(node.length)) {
    throw new Error(`${path}.length: not a number`);
  }
  if (node.type === 'spacer' && node.length === undefined && node.flex !== undefined) {
    if (!(Number.isFinite(node.flex) && node.flex > 0)) throw new Error(`${path}.flex: must be positive`);
  }
  if (node.children) {
    if (!Array.isArray(node.children)) throw new Error(`${path}.children: not an array`);
    node.children.forEach((child, i) => validate(child, `${path}.children[${i}]`, family));
  }
  if (node.type === 'widget') {
    if (!node.children || !node.children.length) throw new Error(`${path}: empty widget`);
    if (node.refreshAfter && Number.isNaN(Date.parse(node.refreshAfter))) {
      throw new Error(`${path}: bad refreshAfter`);
    }
    const isLockScreen = family.startsWith('accessory');
    if (node.padding === undefined && !isLockScreen) {
      // Home widgets always carry explicit padding; lock screen roots are bare stacks.
    }
  }
}

function collectText(node, out = []) {
  if (node.type === 'text') out.push(node.text);
  if (node.type === 'date') out.push('[date]');
  if (node.children) node.children.forEach((child) => collectText(child, out));
  return out;
}

function collectImages(node, out = []) {
  if (node.type === 'image') out.push(node.src);
  if (node.children) node.children.forEach((child) => collectImages(child, out));
  return out;
}

function findWidgets(node, out = []) {
  if (node.type === 'widget') out.push(node);
  if (node.children) node.children.forEach((child) => findWidgets(child, out));
  return out;
}

function collectTextNodes(node, out = []) {
  if (node.type === 'text') out.push(node);
  if (node.children) node.children.forEach((child) => collectTextNodes(child, out));
  return out;
}

function assertNoTapUrl(node, path = 'root') {
  assert(node.url === undefined, `${path}: unexpected tap url ${node.url}`);
  if (node.children) node.children.forEach((child, i) => assertNoTapUrl(child, `${path}.children[${i}]`));
}

function footnoteGap(node, footnote, parent = null) {
  if (node.type === 'text' && node.text === footnote) {
    const siblings = parent ? parent.children : [];
    const index = siblings.indexOf(node);
    const previous = index > 0 ? siblings[index - 1] : null;
    return previous && previous.type === 'spacer' && previous.length !== undefined ? previous.length : null;
  }
  for (const child of node.children || []) {
    const gap = footnoteGap(child, footnote, node);
    if (gap !== null) return gap;
  }
  return null;
}

const families = [
  'systemSmall',
  'systemMedium',
  'systemLarge',
  'accessoryInline',
  'accessoryCircular',
  'accessoryRectangular',
];

const fixtures = {
  pass: passBody(),
  plus: plusBody(),
  noPass: { balance: '38.57', total_used: '0.00', token_pass: null },
  noPassZero: { balance: '0.00', token_pass: null },
  idle: passBody({
    pass: {
      remaining: '5.00',
      window: windowFixture({ used: '0', started_at: null, resets_at: null }),
    },
  }),
  exhausted: passBody({ pass: { remaining: '0.00' } }),
  exhaustedNegative: passBody({ pass: { remaining: '-0.15' } }),
  legacy: {
    balance: '12.00',
    token_pass: {
      remaining: '12.34',
      resets_at: iso(9 * 86400e3),
      window: windowFixture({ limit: '4.00', used: '1.25' }),
    },
  },
  missingMonthly: passBody({ pass: { remaining: null } }),
  overLimit: passBody({ pass: { window: windowFixture({ limit: '1.00', used: '2.00' }) } }),
  tinyUsage: passBody({
    pass: {
      granted: '5',
      remaining: '4.9944786536',
      window: windowFixture({
        limit: '1',
        used: '0.0055213464',
        started_at: iso(-3600e3),
        resets_at: iso(4 * 3600e3),
      }),
    },
  }),
  reportedMixedUsage: passBody({
    top: { total_used: '0.598971087' },
    pass: {
      granted: '5',
      remaining: '4.9944786536',
      window: windowFixture({
        limit: '1',
        used: '0.0055213464',
        started_at: iso(-3600e3),
        resets_at: iso(4 * 3600e3),
      }),
    },
  }),
  totalExhausted: passBody({
    top: { total_used: '5.00' },
    pass: { remaining: '4.75' },
  }),
};

const results = [];

async function expect(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertIncludes(texts, values, label = '') {
  for (const value of values) {
    assert(texts.includes(value), `${label} missing ${JSON.stringify(value)} in: ${texts.join(' | ')}`);
  }
}

function assertExcludes(texts, values, label = '') {
  for (const value of values) {
    assert(!texts.includes(value), `${label} unexpected ${JSON.stringify(value)} in: ${texts.join(' | ')}`);
  }
}

function assertNoSubstring(texts, value, label = '') {
  assert(!texts.some((t) => t.includes(value)), `${label} unexpected substring ${JSON.stringify(value)} in: ${texts.join(' | ')}`);
}

/* ------------------------------------------------------------------ */
/* Happy paths                                                         */
/* ------------------------------------------------------------------ */

await expect('all families render valid DSL for every fixture', async () => {
  for (const [fixtureName, body] of Object.entries(fixtures)) {
    for (const family of families) {
      const ctx = createCtx({ family, response: response(200, body) });
      const dsl = await widget(ctx);
      validate(dsl, `root(${fixtureName}/${family})`, family);
      assert(dsl.type === 'widget', `${fixtureName}/${family}: root is not widget`);
      for (const node of collectTextNodes(dsl)) {
        assert(node.maxLines >= 1, `${fixtureName}/${family}: text missing maxLines`);
        assert(node.minScale > 0 && node.minScale <= 1, `${fixtureName}/${family}: text bad minScale`);
      }
    }
  }
});

await expect('medium: shows 5h + monthly usage, amounts, resets, no extra balance', async () => {
  const ctx = createCtx({ response: response(200, passBody()) });
  const dsl = await widget(ctx);
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['5 小时', '每月', '25.0%', '$0.25 / $1.00', '$0.75 剩余', '$1.25 / $5.00', '$3.75 剩余'], 'medium');
  assert(texts.filter((t) => t === '25.0%').length === 2, 'both tiers should be 25.0%');
  assertNoSubstring(texts, ' 可用', 'medium');
  assertNoSubstring(texts, '剩余 /', 'medium');
  assertNoSubstring(texts, ' 已用', 'medium');
  assert(
    texts.indexOf('$0.25 / $1.00') < texts.indexOf('$0.75 剩余') &&
      texts.indexOf('$0.75 剩余') < texts.indexOf('$1.25 / $5.00') &&
      texts.indexOf('$1.25 / $5.00') < texts.indexOf('$3.75 剩余'),
    `medium amounts should read used/total on the left and remaining on the right: ${texts.join(' | ')}`
  );
  assert(texts.some((t) => t.includes('后重置')), 'missing reset countdown');
  assert(texts.includes('[date]'), 'missing relative fetched date');
  assertNoSubstring(texts, '38.57', 'medium');
  assertNoSubstring(texts, 'AI Gateway 余额', 'medium');
  assert(dsl.refreshAfter, 'missing refreshAfter');
  assertNoTapUrl(dsl);
  assert(dsl.children[0].backgroundGradient, 'missing card background');
  assert(collectImages(dsl).includes('sf-symbol:triangle.fill'), 'missing brand icon');
  assert(!texts.includes('缓存'), 'fresh response must not be stale');

  const withScope = await widget(
    createCtx({ env: { VERCEL_SCOPE: 'acme-team' }, response: response(200, passBody()) })
  );
  validate(withScope, 'root(scoped-env)', 'systemMedium');
  assertNoTapUrl(withScope);
  assertExcludes(collectText(withScope), ['AI Gateway 控制台', 'vercel.com'], 'scope env should be ignored');
});

await expect('small: compact rows, no relative date, no per-row reset in top line', async () => {
  const ctx = createCtx({ family: 'systemSmall', response: response(200, passBody()) });
  const dsl = await widget(ctx);
  validate(dsl, 'root', 'systemSmall');
  const texts = collectText(dsl);
  assertIncludes(texts, ['5 小时', '每月', '25.0%', '$0.25/$1.00', '$1.25/$5.00'], 'small');
  assert(texts.some((t) => /后重置$/.test(t)), 'small should show compact reset countdown');
  assert(!texts.includes('[date]'), 'small should not include the relative date');
  assertNoSubstring(texts, '38.57', 'small');
  assertNoSubstring(texts, ' 剩余 / ', 'small');
  for (const node of collectTextNodes(dsl)) {
    assert(node.maxLines >= 1, 'small text missing maxLines');
    assert(node.minScale > 0 && node.minScale <= 1, `small text bad minScale ${node.minScale}`);
  }
});

await expect('medium/small: reset countdown format is human readable', async () => {
  const body = passBody({
    pass: {
      window: windowFixture({ resets_at: iso(2 * 3600e3 + 15 * 60e3 + 30e3) }),
      resets_at: iso(18 * 86400e3 + 4 * 3600e3 + 30e3),
    },
  });
  const medium = collectText(await widget(createCtx({ response: response(200, body) })));
  assert(medium.includes('2小时15分后重置'), `medium window reset wrong: ${medium.join(' | ')}`);
  assert(medium.includes('18天4小时后重置'), `medium monthly reset wrong: ${medium.join(' | ')}`);

  const small = collectText(await widget(createCtx({ family: 'systemSmall', response: response(200, body) })));
  assert(small.includes('2h15m后重置'), `small window reset wrong: ${small.join(' | ')}`);
  assert(small.includes('18d4h后重置'), `small monthly reset wrong: ${small.join(' | ')}`);
});

await expect('percent formatting: home shows one decimal truncated; lock screens stay integer', async () => {
  const body = passBody({ pass: { granted: '3.00', remaining: '2.00' } });
  const texts = collectText(await widget(createCtx({ response: response(200, body) })));
  assertIncludes(texts, ['33.3%', '25.0%'], 'percent');
  assertIncludes(texts, ['$1.00 / $3.00', '$2.00 剩余'], 'monthly amount');

  const nearOne = passBody({ pass: { granted: '5.00', remaining: '0.05' } });
  const nearOneTexts = collectText(await widget(createCtx({ response: response(200, nearOne) })));
  assertIncludes(nearOneTexts, ['99.0%', '$4.95 / $5.00', '$0.05 剩余'], '99.0% must not round up to 100%');

  const inline = collectText(
    await widget(createCtx({ family: 'accessoryInline', response: response(200, body) }))
  );
  assert(inline[0] === 'Token Pass 25% / 33%', `inline should stay integer: ${inline.join(' | ')}`);

  const small = collectText(
    await widget(createCtx({ family: 'systemSmall', response: response(200, body) }))
  );
  assertIncludes(small, ['33.3%', '25.0%'], 'small percent');
});

await expect('idle window: 0%, 空闲, no window countdown', async () => {
  const dsl = await widget(createCtx({ response: response(200, fixtures.idle) }));
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['5 小时', '空闲', '0%', '$0.00 / $1.00', '$1.00 剩余', '$0.00 / $5.00', '$5.00 剩余'], 'idle');
  assert(texts.filter((t) => t.includes('后重置')).length === 1, 'only monthly should have countdown while idle');

  const smallDsl = await widget(createCtx({ family: 'systemSmall', response: response(200, fixtures.idle) }));
  validate(smallDsl, 'root(idle/small)', 'systemSmall');
  const small = collectText(smallDsl);
  assertIncludes(small, ['空闲', '0%', '$0.00/$1.00', '$0.00/$5.00'], 'idle small');
});

await expect('Token Pass Plus: monthly only, PLUS pill and note', async () => {
  const mediumDsl = await widget(createCtx({ response: response(200, plusBody()) }));
  validate(mediumDsl, 'root', 'systemMedium');
  const medium = collectText(mediumDsl);
  assertIncludes(medium, ['PLUS', '每月', '37.5%', 'Token Pass Plus 不含 5 小时限制'], 'plus medium');
  assert(!medium.includes('5 小时'), 'Plus medium should only mention 5 小时 inside the note');
  assert(medium.filter((t) => t === '已用').length === 1, 'Plus medium should render exactly one usage row');

  const smallDsl = await widget(createCtx({ family: 'systemSmall', response: response(200, plusBody()) }));
  validate(smallDsl, 'root', 'systemSmall');
  const small = collectText(smallDsl);
  assertIncludes(small, ['PLUS', '每月', '37.5%', '无 5 小时限制'], 'plus small');
  assert(!small.includes('5 小时'), 'plus small should not have 5-hour row');

  const inline = collectText(await widget(createCtx({ family: 'accessoryInline', response: response(200, plusBody()) })));
  assert(inline[0] === 'Token Pass+ 37%', `plus inline wrong: ${inline.join(' | ')}`);

  const circular = collectText(await widget(createCtx({ family: 'accessoryCircular', response: response(200, plusBody()) })));
  assertIncludes(circular, ['Token Pass+', '37%', '每月'], 'plus circular');

  const rect = collectText(await widget(createCtx({ family: 'accessoryRectangular', response: response(200, plusBody()) })));
  assertIncludes(rect, ['每月', '37%', '无 5 小时限制'], 'plus rectangular');
});

await expect('exhausted monthly: hides 5h row, 100%, 已用尽', async () => {
  for (const [name, body] of [
    ['zero', fixtures.exhausted],
    ['negative', fixtures.exhaustedNegative],
  ]) {
    const dsl = await widget(createCtx({ response: response(200, body) }));
    validate(dsl, `root(${name})`, 'systemMedium');
    const texts = collectText(dsl);
    assertNoSubstring(texts, '5 小时', name);
    assertIncludes(texts, ['每月', '100%', '已用尽', '$5.00 / $5.00'], name);
    assertNoSubstring(texts, '$0.00 已用', name);
    assert(texts.some((t) => t.includes('后重置')), `${name}: missing monthly reset`);
  }

  const inline = collectText(await widget(createCtx({ family: 'accessoryInline', response: response(200, fixtures.exhausted) })));
  assert(inline[0] === 'Token Pass 100%', `exhausted inline wrong: ${inline.join(' | ')}`);

  const rectangular = collectText(await widget(createCtx({ family: 'accessoryRectangular', response: response(200, fixtures.exhausted) })));
  assertIncludes(rectangular, ['每月', '100%'], 'exhausted rectangular');
  assert(!rectangular.includes('5 小时'), 'exhausted rectangular should not have 5h row');
});

await expect('over-limit window is clamped to 100%', async () => {
  const texts = collectText(await widget(createCtx({ response: response(200, fixtures.overLimit) })));
  assertIncludes(texts, ['100%'], 'overLimit');
  assert(!texts.some((t) => t.includes('200%')), 'percent should be clamped');
});

await expect('legacy response without granted: amount-only monthly row', async () => {
  const dsl = await widget(createCtx({ response: response(200, fixtures.legacy) }));
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['5 小时', '每月', '31.2%', '$12.34 剩余', '$1.25 / $4.00', '接口未返回总额度'], 'legacy medium');
  assert(texts.filter((t) => t === '$12.34 剩余').length === 1, 'legacy remaining should not be duplicated');
  assert(!texts.some((t) => t.includes('NaN')), 'legacy should not produce NaN');

  const smallDsl = await widget(createCtx({ family: 'systemSmall', response: response(200, fixtures.legacy) }));
  validate(smallDsl, 'root(legacy/small)', 'systemSmall');
  const small = collectText(smallDsl);
  assertIncludes(small, ['$1.25/$4.00', '$12.34 剩余', '未提供总额度'], 'legacy small');
  assert(small.filter((t) => t === '$12.34 剩余').length === 1, 'legacy small remaining should not be duplicated');

  const inline = collectText(await widget(createCtx({ family: 'accessoryInline', response: response(200, fixtures.legacy) })));
  assert(inline[0] === 'Token Pass 31% / $12.34', `legacy inline wrong: ${inline.join(' | ')}`);

  const circular = collectText(await widget(createCtx({ family: 'accessoryCircular', response: response(200, fixtures.legacy) })));
  assertIncludes(circular, ['31%', '5 小时'], 'legacy circular');
});

await expect('partial payload: monthly unreadable keeps 5h row with warning', async () => {
  const medium = collectText(await widget(createCtx({ response: response(200, fixtures.missingMonthly) })));
  assertIncludes(medium, ['5 小时', '25.0%', '月度 Token Pass 余额不可读，仅显示 5 小时窗口'], 'missingMonthly medium');
  assert(!medium.includes('每月'), 'missingMonthly medium should not show monthly row');

  const small = collectText(await widget(createCtx({ family: 'systemSmall', response: response(200, fixtures.missingMonthly) })));
  assertIncludes(small, ['5 小时', '25.0%', '月度余额不可读'], 'missingMonthly small');
});

/* ------------------------------------------------------------------ */
/* Model conversion                                                    */
/* ------------------------------------------------------------------ */

const modelOptions = [
  'GLM 5.3',
  'GLM 5.4',
  'GLM 5.3 Flash',
  'Kimi K3',
  'Kimi K3.1 Pro',
  'DeepSeek V4.1 Flash',
  'DeepSeek V4.1 Flash 1017',
  'DeepSeek V4.1 Flash 1214',
  'Amazon Ergo 1.0',
];

function modelEnv(value) {
  return { TOKEN_PASS_MODEL: value };
}

await expect('module YAML exposes a TOKEN_PASS_MODEL picker with 9 fixed models + 不折算, no peak/off-peak copy', async () => {
  const match = yamlSource.match(/  TOKEN_PASS_MODEL:\n([\s\S]*?)\n  [A-Z_]+:/);
  assert(match, 'TOKEN_PASS_MODEL schema missing from module YAML');
  const block = match[1];
  assert(block.includes('name: 折算模型'), 'picker name missing');
  assert(block.includes('default_value: "不折算"'), 'picker default_value missing');
  const options = [...block.matchAll(/^      - "(.+)"$/gm)].map((m) => m[1]);
  assert(
    JSON.stringify(options) === JSON.stringify(['不折算', ...modelOptions]),
    `picker options mismatch: ${JSON.stringify(options)}`
  );
  for (const key of ['VERCEL_AI_GATEWAY_API_KEY', 'REFRESH_MINUTES', 'VERCEL_CREDITS_URL']) {
    assert(yamlSource.includes(`  ${key}:\n`), `env_schema missing ${key}`);
  }
  assert(!yamlSource.includes('VERCEL_SCOPE'), 'VERCEL_SCOPE should be removed from module YAML');
  assert(!yamlSource.includes('Vercel 范围'), 'scope env schema should be removed from module YAML');
  assert(!/闲时|峰时|峰谷|peak|off-peak/i.test(yamlSource), 'module YAML should not expose peak/off-peak wording');
  assert(!yamlSource.includes('直接打开对应 AI Gateway'), 'tap-to-open copy should be removed from module YAML');
  assert(yamlSource.includes('点按小组件刷新数据'), 'module description should mention tap-to-refresh');
});

await expect('module YAML declares the hosted Vercel icon for the module list', async () => {
  assert(
    yamlSource.includes(
      'icon: "https://raw.githubusercontent.com/usxs/egern-vercel-token-pass/main/vercel-icon.png"'
    ),
    'module icon should point to the hosted Vercel icon'
  );
  const icon = await readFile(join(here, '..', 'vercel-icon.png'));
  assert(icon.length > 500, 'vercel-icon.png is unexpectedly small');
  assert(icon[0] === 0x89 && icon.slice(1, 4).toString('ascii') === 'PNG', 'vercel-icon.png is not a PNG');
});

await expect('model footnote leaves a clear gap below the amounts', async () => {
  const medium = await widget(createCtx({ env: modelEnv('GLM 5.3'), response: response(200, passBody()) }));
  assert(
    footnoteGap(medium, '按 GLM 5.3 等值折算') === 8,
    `medium model footnote gap should be 8, got ${footnoteGap(medium, '按 GLM 5.3 等值折算')}`
  );
  const small = await widget(
    createCtx({ family: 'systemSmall', env: modelEnv('GLM 5.3'), response: response(200, passBody()) })
  );
  assert(
    footnoteGap(small, '按 GLM 5.3 折算') === 10,
    `small model footnote gap should be 10, got ${footnoteGap(small, '按 GLM 5.3 折算')}`
  );
  const plusMedium = await widget(
    createCtx({ env: modelEnv('DeepSeek V4.1 Flash'), response: response(200, plusBody()) })
  );
  assert(
    footnoteGap(plusMedium, '按 DeepSeek V4.1 Flash 等值折算') === 6,
    `Plus medium model footnote gap should be 6, got ${footnoteGap(plusMedium, '按 DeepSeek V4.1 Flash 等值折算')}`
  );
  const plusSmall = await widget(
    createCtx({ family: 'systemSmall', env: modelEnv('GLM 5.3'), response: response(200, plusBody()) })
  );
  assert(
    footnoteGap(plusSmall, '按 GLM 5.3 折算') === 5,
    `Plus small model footnote gap should be 5, got ${footnoteGap(plusSmall, '按 GLM 5.3 折算')}`
  );
});

await expect('Token Pass + GLM 5.3: every home amount converts to equivalent USD', async () => {
  const mediumDsl = await widget(createCtx({ env: modelEnv('GLM 5.3'), response: response(200, passBody()) }));
  validate(mediumDsl, 'root', 'systemMedium');
  const medium = collectText(mediumDsl);
  assertIncludes(medium, ['25.0%', '$5.00 / $20.00', '$15.00 剩余', '$25.00 / $100.00', '$75.00 剩余', '按 GLM 5.3 等值折算'], 'GLM medium');
  assertExcludes(medium, ['$0.25 / $1.00', '$1.25 / $5.00', '$3.75 剩余'], 'GLM medium');
  assert(!medium.some((t) => t.includes('38.57')), 'balance should stay hidden');

  const smallDsl = await widget(createCtx({ family: 'systemSmall', env: modelEnv('GLM 5.3'), response: response(200, passBody()) }));
  validate(smallDsl, 'root', 'systemSmall');
  const small = collectText(smallDsl);
  assertIncludes(small, ['25.0%', '$5.00/$20.00', '$25.00/$100.00', '按 GLM 5.3 折算'], 'GLM small');
  assert(!small.includes('$15.00 剩余'), 'small should not include right-side amounts');
  assertNoSubstring(small, ' 剩余 / ', 'GLM small');
});

await expect('small card uses short model names and tight-scale hints so long text fits', async () => {
  const cases = [
    ['DeepSeek V4.1 Flash 1214', 'DeepSeek 1214', '$12.50/$50.00'],
    ['DeepSeek V4.1 Flash 1017', 'DeepSeek 1017', '$12.50/$50.00'],
    ['DeepSeek V4.1 Flash', 'DeepSeek', '$12.50/$50.00'],
    ['Amazon Ergo 1.0', 'Ergo 1.0', '$6.25/$25.00'],
  ];
  for (const [modelName, shortName, amount] of cases) {
    const dsl = await widget(
      createCtx({ family: 'systemSmall', env: modelEnv(modelName), response: response(200, passBody()) })
    );
    validate(dsl, `root(small-model/${modelName})`, 'systemSmall');
    const texts = collectText(dsl);
    assertIncludes(texts, [amount, '按 ' + shortName + ' 折算'], `small ${modelName}`);
    assertNoSubstring(texts, '等值折算', `small ${modelName}`);
  }
  const footnote = collectTextNodes(
    await widget(createCtx({ family: 'systemSmall', env: modelEnv('DeepSeek V4.1 Flash 1214'), response: response(200, passBody()) }))
  ).find((node) => node.text.includes('折算'));
  assert(footnote && footnote.maxLines === 1, 'small model footnote should be single-line');
  assert(footnote.minScale <= 0.7, `small model footnote minScale was ${footnote.minScale}`);
});

await expect('Token Pass Plus: auto-detected with or without window and uses the Plus allowance', async () => {
  const glm = collectText(
    await widget(createCtx({ env: modelEnv('GLM 5.3'), response: response(200, plusBody()) }))
  );
  assertIncludes(glm, ['PLUS', '37.5%', '$75.00 / $200.00', '$125.00 剩余', 'Token Pass Plus 不含 5 小时限制', '按 GLM 5.3 等值折算'], 'Plus GLM');
  assert(glm.filter((t) => t === '已用').length === 1, 'Plus GLM should render exactly one usage row');
  assert(!glm.includes('5 小时'), 'Plus GLM should have no 5h row');

  const deepseek = collectText(
    await widget(createCtx({ env: modelEnv('DeepSeek V4.1 Flash'), response: response(200, plusBody()) }))
  );
  assertIncludes(deepseek, ['37.5%', '$37.50 / $100.00', '$62.50 剩余', '按 DeepSeek V4.1 Flash 等值折算'], 'Plus DeepSeek');

  // Existing configs saved with the old tier-suffixed DeepSeek names still map
  // to the single fixed DeepSeek allowance.
  for (const legacyName of ['DeepSeek V4.1 Flash（闲时）', 'DeepSeek V4.1 Flash（峰时）']) {
    const legacyAlias = collectText(
      await widget(createCtx({ env: modelEnv(legacyName), response: response(200, plusBody()) }))
    );
    assertIncludes(
      legacyAlias,
      ['37.5%', '$37.50 / $100.00', '$62.50 剩余', '按 DeepSeek V4.1 Flash 等值折算'],
      `Plus DeepSeek alias ${legacyName}`
    );
    assertNoSubstring(legacyAlias, '闲时', `Plus DeepSeek alias ${legacyName}`);
    assertNoSubstring(legacyAlias, '峰时', `Plus DeepSeek alias ${legacyName}`);
  }

  const glm54 = collectText(
    await widget(createCtx({ env: modelEnv('GLM 5.4'), response: response(200, plusBody()) }))
  );
  assertIncludes(glm54, ['37.5%', '$56.25 / $150.00', '$93.75 剩余', '按 GLM 5.4 等值折算'], 'Plus GLM 5.4');

  // First-period Plus can be prorated below $15; a null window still identifies Plus.
  const proratedPlus = passBody({
    pass: { granted: '6.00', remaining: '4.00', window: null },
  });
  const proratedDsl = await widget(
    createCtx({ env: modelEnv('DeepSeek V4.1 Flash'), response: response(200, proratedPlus) })
  );
  validate(proratedDsl, 'root', 'systemMedium');
  const prorated = collectText(proratedDsl);
  assertIncludes(prorated, ['PLUS', '33.3%', '$10.00 / $30.00', '$20.00 剩余', 'Token Pass Plus 不含 5 小时限制', '按 DeepSeek V4.1 Flash 等值折算'], 'prorated Plus');
  assert(!prorated.includes('5 小时'), 'prorated Plus must not render a 5h row');
});

await expect('tiny usage keeps visible decimals instead of collapsing to 0% (reported JSON)', async () => {
  const body = passBody({
    pass: {
      granted: '5',
      remaining: '4.9944786536',
      window: windowFixture({
        limit: '1',
        used: '0.0055213464',
        started_at: iso(-3600e3),
        resets_at: iso(4 * 3600e3),
      }),
    },
  });

  const raw = collectText(await widget(createCtx({ response: response(200, body) })));
  assertIncludes(raw, ['0.5%', '0.1%', '$0.01 / $1.00', '$0.99 剩余', '$0.01 / $5.00', '$4.99 剩余'], 'tiny usage raw');
  assertNoSubstring(raw, '已用 0%', 'tiny raw usage');

  const medium = collectText(
    await widget(createCtx({ env: modelEnv('DeepSeek V4.1 Flash'), response: response(200, body) }))
  );
  assertIncludes(
    medium,
    ['0.5%', '0.1%', '$0.06 / $10.00', '$9.94 剩余', '$0.06 / $50.00', '$49.94 剩余', '按 DeepSeek V4.1 Flash 等值折算'],
    'tiny usage DeepSeek'
  );
  assertNoSubstring(medium, '已用 0%', 'tiny converted usage');
  assertNoSubstring(medium, '$0.00 /', 'tiny converted usage');

  const circular = collectText(
    await widget(createCtx({ family: 'accessoryCircular', env: modelEnv('DeepSeek V4.1 Flash'), response: response(200, body) }))
  );
  assertIncludes(circular, ['0.55%', '5 小时'], 'tiny usage circular');
});

await expect('monthly prefers total_used when larger; reported mixed usage converts correctly', async () => {
  const rawDsl = await widget(createCtx({ response: response(200, fixtures.reportedMixedUsage) }));
  validate(rawDsl, 'root(reported)', 'systemMedium');
  const raw = collectText(rawDsl);
  assertIncludes(
    raw,
    ['0.5%', '11.9%', '$0.01 / $1.00', '$0.99 剩余', '$0.60 / $5.00', '$4.40 剩余'],
    'reported mixed usage raw'
  );
  assertExcludes(raw, ['0.11%', '$0.01 / $5.00', '$4.99 剩余'], 'reported mixed usage raw');
  assertNoSubstring(raw, '已用 0%', 'reported mixed usage raw');

  const deepseekDsl = await widget(
    createCtx({ env: modelEnv('DeepSeek V4.1 Flash'), response: response(200, fixtures.reportedMixedUsage) })
  );
  validate(deepseekDsl, 'root(reported/DeepSeek)', 'systemMedium');
  const deepseek = collectText(deepseekDsl);
  assertIncludes(
    deepseek,
    ['0.5%', '11.9%', '$0.06 / $10.00', '$9.94 剩余', '$5.99 / $50.00', '$44.01 剩余', '按 DeepSeek V4.1 Flash 等值折算'],
    'reported mixed usage DeepSeek'
  );
  assertExcludes(deepseek, ['$0.01 / $10.00', '$0.06 / $50.00', '$49.94 剩余'], 'reported mixed usage DeepSeek');

  const smallDsl = await widget(
    createCtx({ family: 'systemSmall', env: modelEnv('GLM 5.3'), response: response(200, fixtures.reportedMixedUsage) })
  );
  validate(smallDsl, 'root(reported/small)', 'systemSmall');
  const small = collectText(smallDsl);
  assertIncludes(small, ['0.5%', '11.9%', '$0.11/$20.00', '$11.98/$100.00', '按 GLM 5.3 折算'], 'reported mixed usage small GLM');

  const inline = collectText(
    await widget(createCtx({ family: 'accessoryInline', response: response(200, fixtures.reportedMixedUsage) }))
  );
  assert(inline[0] === 'Token Pass 0.55% / 11%', `reported inline wrong: ${inline.join(' | ')}`);
});

await expect('monthly prefers larger cumulative total_used when remaining only tracks recent usage', async () => {
  // Live /v1/credits payload (2026-12-25): remaining reports granted minus
  // today's usage (4.929), while total_used is the real monthly cumulative
  // spend (0.667247709) verified against Vercel's usage API. The larger valid
  // ledger must win and be converted with the chosen model's factor.
  const dailyReset = passBody({
    top: { total_used: '0.667247709' },
    pass: { granted: '5.00', remaining: '4.929', window: windowFixture({ limit: '1.00', used: '0.0046' }) },
  });
  const raw = collectText(await widget(createCtx({ response: response(200, dailyReset) })));
  assertIncludes(raw, ['0.4%', '13.3%', '$0.67 / $5.00', '$4.33 剩余'], 'daily-reset remaining raw');
  assertExcludes(raw, ['1.4%', '$0.71 / $5.00', '$4.29 剩余'], 'daily-reset remaining raw');
  assertNoSubstring(raw, 'NaN', 'daily-reset remaining raw');

  const converted = collectText(
    await widget(createCtx({ env: modelEnv('DeepSeek V4.1 Flash'), response: response(200, dailyReset) }))
  );
  assertIncludes(
    converted,
    ['0.4%', '13.3%', '$0.05 / $10.00', '$9.95 剩余', '$6.67 / $50.00', '$43.33 剩余', '按 DeepSeek V4.1 Flash 等值折算'],
    'daily-reset remaining DeepSeek'
  );
  assertExcludes(converted, ['1.4%', '$0.71 / $50.00', '$49.29 剩余'], 'daily-reset remaining DeepSeek');

  const small = collectText(
    await widget(createCtx({ family: 'systemSmall', env: modelEnv('GLM 5.3'), response: response(200, dailyReset) }))
  );
  assertIncludes(small, ['0.4%', '13.3%', '$0.09/$20.00', '$13.34/$100.00', '按 GLM 5.3 折算'], 'daily-reset remaining small');
});

await expect('larger total_used wins, caps at granted, and invalid or lagging total_used falls back to remaining', async () => {
  const large = collectText(
    await widget(createCtx({ response: response(200, passBody({ top: { total_used: '4.99' } })) }))
  );
  assertIncludes(large, ['99.8%', '$4.99 / $5.00', '$0.01 剩余', '5 小时'], 'large total_used');

  for (const [name, body] of [
    ['total_used == granted', passBody({ top: { total_used: '5.00' } })],
    ['total_used > granted', passBody({ top: { total_used: '9.99' } })],
  ]) {
    const texts = collectText(await widget(createCtx({ response: response(200, body) })));
    assertNoSubstring(texts, '5 小时', name);
    assertIncludes(texts, ['100%', '已用尽', '$5.00 / $5.00'], name);
  }

  // Window usage differing from monthly spend no longer suppresses total_used.
  const windowHeavy = passBody({
    top: { total_used: '4.30' },
    pass: { remaining: '3.75', window: windowFixture({ limit: '1', used: '0.40' }) },
  });
  const texts = collectText(await widget(createCtx({ response: response(200, windowHeavy) })));
  assertIncludes(texts, ['86.0%', '$4.30 / $5.00', '$0.70 剩余', '5 小时'], 'window usage differs from monthly spend');
});

await expect('window-bound anomaly with total_used reaching granted hides 5h row and reports 100% / 已用尽', async () => {
  for (const [name, body] of [
    ['total_used == granted', fixtures.totalExhausted],
    ['total_used > granted', passBody({ top: { total_used: '9.99' }, pass: { remaining: '4.75' } })],
  ]) {
    const dsl = await widget(createCtx({ response: response(200, body) }));
    validate(dsl, `root(${name})`, 'systemMedium');
    const texts = collectText(dsl);
    assertNoSubstring(texts, '5 小时', name);
    assertIncludes(texts, ['每月', '100%', '已用尽', '$5.00 / $5.00'], name);
    assert(!texts.some((t) => t.includes('NaN')), `${name}: should not produce NaN`);
  }

  const inline = collectText(await widget(createCtx({ family: 'accessoryInline', response: response(200, fixtures.totalExhausted) })));
  assert(inline[0] === 'Token Pass 100%', `total_used exhausted inline wrong: ${inline.join(' | ')}`);
});

await expect('invalid total_used never breaks granted - remaining (missing, invalid, lagging)', async () => {
  const basePass = {
    granted: '5.00',
    remaining: '3.75',
    resets_at: iso(18 * 86400e3),
    window: windowFixture(),
  };
  const cases = [
    ['missing', { balance: '38.57', token_pass: basePass }],
    ['negative', passBody({ top: { total_used: '-1.00' } })],
    ['not a number', passBody({ top: { total_used: 'oops' } })],
    ['null', passBody({ top: { total_used: null } })],
  ];
  for (const [name, body] of cases) {
    const texts = collectText(await widget(createCtx({ response: response(200, body) })));
    assertIncludes(texts, ['25.0%', '$1.25 / $5.00', '$3.75 剩余', '5 小时'], `fallback ${name}`);
    assert(!texts.some((t) => t.includes('NaN')), `fallback ${name}: should not produce NaN`);
  }

  // A lagging or smaller total_used must never under-report relative to remaining.
  const lagging = collectText(
    await widget(createCtx({ response: response(200, passBody({ top: { total_used: '0.10' } })) }))
  );
  assertIncludes(lagging, ['25.0%', '$1.25 / $5.00', '$3.75 剩余'], 'lagging total_used');

  // Even a window-bound remaining stays on remaining when total_used is unusable.
  const anomalyWithoutTotal = passBody({
    top: { total_used: 'oops' },
    pass: { remaining: '4.75', window: windowFixture({ limit: '1', used: '0.25' }) },
  });
  const fallback = collectText(await widget(createCtx({ response: response(200, anomalyWithoutTotal) })));
  assertIncludes(fallback, ['5.0%', '$0.25 / $5.00', '$4.75 剩余', '5 小时'], 'window-bound fallback without total');
});

await expect('tiny positive usage shows <0.1% on home and <0.01% on lock screen', async () => {
  const body = passBody({
    pass: {
      granted: '5',
      remaining: '4.9999',
      window: windowFixture({ limit: '1', used: '0.00001' }),
    },
  });
  const medium = collectText(await widget(createCtx({ response: response(200, body) })));
  assert(medium.filter((t) => t === '<0.1%').length === 2, `expected two <0.1% labels: ${medium.join(' | ')}`);
  assertNoSubstring(medium, '已用 0%', 'tiny positive percent');
  const circular = collectText(
    await widget(createCtx({ family: 'accessoryCircular', response: response(200, body) }))
  );
  assertIncludes(circular, ['<0.01%', '每月'], 'tiny positive circular');
});

await expect('Token Pass prorated allowance keeps Token Pass multiplier', async () => {
  const proratedPass = passBody({
    pass: {
      granted: '2.50',
      remaining: '2.00',
      window: windowFixture({ limit: '0.50', used: '0.10' }),
    },
  });
  const dsl = await widget(createCtx({ env: modelEnv('GLM 5.3'), response: response(200, proratedPass) }));
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['5 小时', '每月', '20.0%', '$2.00 / $10.00', '$8.00 剩余', '$10.00 / $50.00', '$40.00 剩余', '按 GLM 5.3 等值折算'], 'prorated Token Pass');
  assert(!texts.includes('PLUS'), 'prorated Token Pass must not be labeled PLUS');
});

await expect('every picker model converts to its documented full-month equivalent', async () => {
  const full = {
    'GLM 5.3': 100,
    'GLM 5.4': 75,
    'GLM 5.3 Flash': 25,
    'Kimi K3': 25,
    'Kimi K3.1 Pro': 25,
    'DeepSeek V4.1 Flash': 50,
    'DeepSeek V4.1 Flash 1017': 50,
    'DeepSeek V4.1 Flash 1214': 50,
    'Amazon Ergo 1.0': 25,
  };
  for (const name of modelOptions) {
    const texts = collectText(
      await widget(createCtx({ env: modelEnv(name), response: response(200, passBody()) }))
    );
    const remaining = (3.75 / 5) * full[name];
    const granted = full[name];
    const spent = (1.25 / 5) * full[name];
    assertIncludes(
      texts,
      [
        `$${spent.toFixed(2)} / $${granted.toFixed(2)}`,
        `$${remaining.toFixed(2)} 剩余`,
        `按 ${name} 等值折算`,
      ],
      `model ${name}`
    );
  }
});

await expect('model IDs, casing and whitespace resolve to the canonical model', async () => {
  const byId = collectText(
    await widget(createCtx({ env: modelEnv('deepseek/deepseek-v4.1-flash-1214'), response: response(200, passBody()) }))
  );
  assertIncludes(byId, ['$12.50 / $50.00', '$37.50 剩余', '按 DeepSeek V4.1 Flash 1214 等值折算'], 'by id');

  const byShortId = collectText(
    await widget(createCtx({ env: modelEnv('  deepseek-v4.1-flash  '), response: response(200, passBody()) }))
  );
  assertIncludes(byShortId, ['$12.50 / $50.00', '$37.50 剩余', '按 DeepSeek V4.1 Flash 等值折算'], 'by short id');

  const byCase = collectText(
    await widget(createCtx({ env: modelEnv('  glm 5.3  '), response: response(200, passBody()) }))
  );
  assertIncludes(byCase, ['$25.00 / $100.00', '$75.00 剩余', '按 GLM 5.3 等值折算'], 'by case');

  for (const legacyName of ['DeepSeek V4.1 Flash（闲时）', 'DeepSeek V4.1 Flash（峰时）']) {
    const legacyAlias = collectText(
      await widget(createCtx({ env: modelEnv(legacyName), response: response(200, passBody()) }))
    );
    assertIncludes(
      legacyAlias,
      ['$12.50 / $50.00', '$37.50 剩余', '按 DeepSeek V4.1 Flash 等值折算'],
      `legacy alias ${legacyName}`
    );
    assertNoSubstring(legacyAlias, '闲时', `legacy alias ${legacyName}`);
    assertNoSubstring(legacyAlias, '峰时', `legacy alias ${legacyName}`);
  }

  const legacy1017 = collectText(
    await widget(
      createCtx({ env: modelEnv('DeepSeek V4.1 Flash 1017（闲时）'), response: response(200, passBody()) })
    )
  );
  assertIncludes(legacy1017, ['$12.50 / $50.00', '$37.50 剩余', '按 DeepSeek V4.1 Flash 1017 等值折算'], 'legacy 1017 alias');

  const glm54 = collectText(
    await widget(createCtx({ env: modelEnv('GLM 5.4'), response: response(200, passBody()) }))
  );
  assertIncludes(glm54, ['$18.75 / $75.00', '$56.25 剩余', '按 GLM 5.4 等值折算'], 'GLM 5.4');
});

await expect('不折算, empty, off and unknown model names keep the original view', async () => {
  for (const value of [undefined, '', '   ', '不折算', 'off', 'none', 'unknown-model']) {
    const ctx = createCtx({ response: response(200, passBody()) });
    if (value !== undefined) ctx.env.TOKEN_PASS_MODEL = value;
    const texts = collectText(await widget(ctx));
    assertIncludes(texts, ['$0.25 / $1.00', '$0.75 剩余', '$1.25 / $5.00', '$3.75 剩余'], `off ${JSON.stringify(value)}`);
    assert(!texts.some((t) => t.includes('等值折算')), `off ${JSON.stringify(value)} should not show model note`);
  }
});

await expect('legacy amount-only responses convert in home and lock screen widgets', async () => {
  const medium = collectText(
    await widget(createCtx({ env: modelEnv('Kimi K3'), response: response(200, fixtures.legacy) }))
  );
  assertIncludes(medium, ['$61.70 剩余', '$6.25 / $20.00', '$13.75 剩余', '接口未返回总额度', '按 Kimi K3 等值折算'], 'legacy medium converted');

  const inline = collectText(
    await widget(createCtx({ family: 'accessoryInline', env: modelEnv('Kimi K3'), response: response(200, fixtures.legacy) }))
  );
  assert(inline[0] === 'Token Pass 31% / $61.70', `legacy inline converted wrong: ${inline.join(' | ')}`);

  const circular = collectText(
    await widget(createCtx({ family: 'accessoryCircular', env: modelEnv('Kimi K3'), response: response(200, fixtures.legacy) }))
  );
  assertIncludes(circular, ['Token Pass', '31%', '5 小时'], 'legacy circular uses highest tier percent');

  const rect = collectText(
    await widget(createCtx({ family: 'accessoryRectangular', env: modelEnv('Kimi K3'), response: response(200, fixtures.legacy) }))
  );
  assertIncludes(rect, ['$61.70 剩'], 'legacy rect converted');
});

await expect('exhausted monthly with a selected model shows converted used/total and 已用尽', async () => {
  const texts = collectText(
    await widget(createCtx({ env: modelEnv('GLM 5.3'), response: response(200, fixtures.exhausted) }))
  );
  assertIncludes(texts, ['100%', '已用尽', '$100.00 / $100.00', '按 GLM 5.3 等值折算'], 'exhausted converted');
  assertNoSubstring(texts, '5 小时', 'exhausted converted');
  assert(!texts.some((t) => t.includes('$0.00 已用')), 'exhausted converted should not show spent');
});

await expect('no Pass balance is not model-converted', async () => {
  const medium = collectText(
    await widget(createCtx({ env: modelEnv('GLM 5.3'), response: response(200, fixtures.noPass) }))
  );
  assertIncludes(medium, ['$38.57', '没有生效中的 Token Pass'], 'noPass converted model');
  assert(!medium.some((t) => t.includes('等值折算')), 'noPass should not show model note');

  const inline = collectText(
    await widget(createCtx({ family: 'accessoryInline', env: modelEnv('GLM 5.3'), response: response(200, fixtures.noPass) }))
  );
  assert(inline[0] === '无 Token Pass · 余额 $38.57', `noPass inline model wrong: ${inline.join(' | ')}`);
});

await expect('all families render valid DSL with model conversion for every fixture', async () => {
  for (const [fixtureName, body] of Object.entries(fixtures)) {
    for (const family of families) {
      const dsl = await widget(
        createCtx({ family, env: modelEnv('DeepSeek V4.1 Flash'), response: response(200, body) })
      );
      validate(dsl, `root(model/${fixtureName}/${family})`, family);
    }
  }
  for (const family of families) {
    const dsl = await widget(
      createCtx({ family, env: modelEnv('Amazon Ergo 1.0'), response: response(200, fixtures.pass) })
    );
    validate(dsl, `root(model/pass/${family})`, family);
  }
});

/* ------------------------------------------------------------------ */
/* No active Token Pass                                                */
/* ------------------------------------------------------------------ */

await expect('no Pass (balance 38.57): shows AI Gateway balance instead of tiers', async () => {
  const dsl = await widget(createCtx({ response: response(200, fixtures.noPass) }));
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['没有生效中的 Token Pass', 'AI Gateway 余额', '$38.57', '点按刷新数据'], 'noPass medium');
  assert(!texts.includes('5 小时') && !texts.includes('每月'), 'noPass medium should not show tier labels');
  assertNoTapUrl(dsl);
  assert(dsl.refreshAfter, 'noPass card should carry refreshAfter');

  const smallDsl = await widget(createCtx({ family: 'systemSmall', response: response(200, fixtures.noPass) }));
  validate(smallDsl, 'root', 'systemSmall');
  const small = collectText(smallDsl);
  assertIncludes(small, ['未开通 Token Pass', '当前没有生效中的订阅', 'AI Gateway 余额', '$38.57', '点按刷新数据'], 'noPass small');
  assertNoTapUrl(smallDsl);

  const inline = collectText(await widget(createCtx({ family: 'accessoryInline', response: response(200, fixtures.noPass) })));
  assert(inline[0] === '无 Token Pass · 余额 $38.57', `noPass inline wrong: ${inline.join(' | ')}`);

  const circular = collectText(await widget(createCtx({ family: 'accessoryCircular', response: response(200, fixtures.noPass) })));
  assertIncludes(circular, ['AI Gateway', '$38.57', '无 Token Pass'], 'noPass circular');

  const rect = collectText(await widget(createCtx({ family: 'accessoryRectangular', response: response(200, fixtures.noPass) })));
  assertIncludes(rect, ['无生效中的 Token Pass', 'AI Gateway 余额 $38.57'], 'noPass rectangular');
});

await expect('no Pass with token_pass key missing but balance present', async () => {
  const texts = collectText(await widget(createCtx({ response: response(200, { balance: '38.57' }) })));
  assertIncludes(texts, ['没有生效中的 Token Pass', '$38.57'], 'missing token_pass key');
});

await expect('no Pass with zero balance displays $0.00', async () => {
  const texts = collectText(await widget(createCtx({ response: response(200, fixtures.noPassZero) })));
  assertIncludes(texts, ['没有生效中的 Token Pass', '$0.00'], 'noPassZero');
});

await expect('no Pass without usable balance still renders cleanly', async () => {
  for (const family of ['systemSmall', 'systemMedium', 'accessoryInline', 'accessoryCircular', 'accessoryRectangular']) {
    const dsl = await widget(createCtx({ family, response: response(200, { balance: 'abc', token_pass: null }) }));
    validate(dsl, `root(noBalance/${family})`, family);
    const texts = collectText(dsl);
    assert(!texts.some((t) => t.includes('$')), `${family}: should not show a balance string`);
  }
});

/* ------------------------------------------------------------------ */
/* Malformed payloads                                                  */
/* ------------------------------------------------------------------ */

await expect('malformed payloads render 接口已变化', async () => {
  const badBodies = [
    {},
    { balance: '5.00', token_pass: 'yes' },
    { token_pass: {} },
    { token_pass: { granted: '5', remaining: null, window: null } },
    { token_pass: { window: { limit: '0', used: '0' } } },
    { token_pass: { granted: '5', remaining: '3', window: { limit: '1', used: 'abc' } } },
    { token_pass: [] },
    null,
    'oops',
    [],
  ];
  for (const body of badBodies) {
    for (const family of ['systemMedium', 'accessoryInline']) {
      const dsl = await widget(createCtx({ family, response: response(200, body) }));
      validate(dsl, `root(bad/${family})`, family);
      const texts = collectText(dsl);
      assert(texts.some((t) => t.includes('接口已变化')), `${family} ${JSON.stringify(body)} -> ${texts.join(' | ')}`);
    }
  }
});

await expect('invalid token_pass fields never produce NaN', async () => {
  const body = {
    balance: 'abc',
    token_pass: {
      granted: '5',
      remaining: 'not-a-number',
      resets_at: 'not-a-date',
      window: { limit: '1', used: '0.50', started_at: 'bad', resets_at: 'also-bad' },
    },
  };
  const dsl = await widget(createCtx({ response: response(200, body) }));
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['5 小时', '50.0%', '重置时间未知'], 'invalid fields');
});

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

await expect('missing key: setup card with env hint (all families)', async () => {
  for (const family of families) {
    const dsl = await widget(createCtx({ family, env: { VERCEL_AI_GATEWAY_API_KEY: '   ' } }));
    validate(dsl, `root(missing/${family})`, family);
  }
  const missingDsl = await widget(createCtx({ env: { VERCEL_AI_GATEWAY_API_KEY: '' } }));
  const texts = collectText(missingDsl);
  assertIncludes(texts, ['需要 API Key', 'VERCEL_AI_GATEWAY_API_KEY', '点按刷新数据'], 'missing key');
  assertNoTapUrl(missingDsl);
});

await expect('HTTP error mappings', async () => {
  const cases = [
    [401, { error: 'unauthorized' }, 'Key 无效'],
    [403, { error: 'forbidden' }, '无权读取'],
    [404, { error: 'not found' }, '接口不可用'],
    [429, { error: 'too many requests' }, '查询太频繁'],
    [500, { error: 'boom' }, '服务不可用'],
    [503, { error: 'down' }, '服务不可用'],
    [400, { error: 'bad request' }, '请求失败'],
    [418, { error: 'teapot' }, '请求失败'],
  ];
  for (const [status, body, title] of cases) {
    for (const family of ['systemSmall', 'systemMedium', 'accessoryInline', 'accessoryCircular', 'accessoryRectangular']) {
      const dsl = await widget(createCtx({ family, response: response(status, body) }));
      validate(dsl, `root(${status}/${family})`, family);
      assert(collectText(dsl).some((t) => t.includes(title)), `${status}/${family}: expected ${title}`);
    }
  }
  const forbidden = collectText(await widget(createCtx({ response: response(403, {}) })));
  assert(forbidden.some((t) => t.includes('Token Pass 专属 Key')), '403 should mention Token Pass-scoped key');
  assert(forbidden.some((t) => t.includes('标准 AI Gateway API Key')), '403 should mention standard key');
});

await expect('non-JSON 200 response: 接口已变化', async () => {
  for (const family of ['systemSmall', 'systemMedium', 'accessoryInline']) {
    const dsl = await widget(createCtx({ family, response: brokenJsonResponse(200) }));
    validate(dsl, `root(nonjson/${family})`, family);
    assert(collectText(dsl).some((t) => t.includes('接口已变化')), `${family}: expected bad_shape title`);
  }
});

await expect('network failure without cache: 连接失败 + retry refreshAfter', async () => {
  const dsl = await widget(
    createCtx({
      response: () => {
        throw new Error('offline');
      },
    })
  );
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['连接失败', '检查网络或代理后，等待下一次自动刷新。', '点按刷新数据'], 'network');
  assert(!Number.isNaN(Date.parse(dsl.refreshAfter)), 'error card should carry refreshAfter');
  assertNoTapUrl(dsl);
});

await expect('no widget in any state carries a tap url; hints say 点按刷新数据', async () => {
  const states = [
    ['pass', passBody()],
    ['plus', plusBody()],
    ['noPass', fixtures.noPass],
    ['missingKey', null],
    ['offline', 'offline'],
  ];
  for (const [name, body] of states) {
    for (const family of ['systemSmall', 'systemMedium']) {
      let ctx;
      if (name === 'missingKey') {
        ctx = createCtx({ family, env: { VERCEL_AI_GATEWAY_API_KEY: '' }, response: response(200, passBody()) });
      } else if (name === 'offline') {
        ctx = createCtx({
          family,
          response: () => {
            throw new Error('offline');
          },
        });
      } else {
        ctx = createCtx({ family, response: response(200, body) });
      }
      const dsl = await widget(ctx);
      validate(dsl, `root(tap/${name}/${family})`, family);
      assertNoTapUrl(dsl, `tap/${name}/${family}`);
      const texts = collectText(dsl);
      assertNoSubstring(texts, '点按打开', `tap/${name}/${family}`);
      if (name === 'noPass' || name === 'missingKey' || name === 'offline') {
        assert(texts.includes('点按刷新数据'), `tap/${name}/${family}: missing refresh hint`);
      }
    }
  }
});

/* ------------------------------------------------------------------ */
/* Request shape                                                       */
/* ------------------------------------------------------------------ */

await expect('request uses /v1/credits with Bearer key and timeout', async () => {
  const calls = [];
  const ctx = createCtx({
    env: { VERCEL_AI_GATEWAY_API_KEY: '  sk-trimmed  ' },
    response: async (url, options) => {
      calls.push({ url, options });
      return response(200, passBody());
    },
  });
  await widget(ctx);
  assert(calls.length === 1, `expected one request, got ${calls.length}`);
  assert(calls[0].url === CREDITS_URL, `unexpected url ${calls[0].url}`);
  assert(calls[0].options.headers.Authorization === 'Bearer sk-trimmed', 'Authorization should be trimmed Bearer');
  assert(calls[0].options.headers.Accept === 'application/json', 'missing Accept header');
  assert(calls[0].options.timeout === 8000, 'timeout should be 8000');
});

await expect('VERCEL_CREDITS_URL overrides endpoint', async () => {
  let seen = '';
  const ctx = createCtx({
    env: { VERCEL_CREDITS_URL: 'https://example.com/custom-credits' },
    response: async (url) => {
      seen = url;
      return response(200, passBody());
    },
  });
  await widget(ctx);
  assert(seen === 'https://example.com/custom-credits', `override not used: ${seen}`);
});

/* ------------------------------------------------------------------ */
/* Cache behaviour                                                     */
/* ------------------------------------------------------------------ */

await expect('network failure with cache: stale cached values + 缓存 label', async () => {
  const cache = { usage: { noPass: false, plan: 'Token Pass', tiers: [{ key: 'fiveHour', label: '5 小时', short: '5时', percent: 53, resetsAt: iso(3600e3), idle: false, limit: 1, used: 0.53 }, { key: 'monthly', label: '每月', short: '月', percent: 26, resetsAt: iso(86400e3), granted: 5, remaining: 3.7, used: 1.3 }], balance: null, warning: null }, fetchedAt: now - 10 * 60e3 };
  const dsl = await widget(
    createCtx({
      cache,
      response: () => {
        throw new Error('offline');
      },
    })
  );
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['缓存', '5 小时', '53.0%', '26.0%'], 'stale network');
  assert(collectImages(dsl).includes('sf-symbol:exclamationmark.triangle.fill'), 'stale marker should use warning icon');
});

await expect('500 and bad_shape fall back to cache; fresh success overwrites cache', async () => {
  // Use the real parsed usage from a first successful call.
  const firstCtx = createCtx({ response: response(200, passBody()) });
  await widget(firstCtx);
  const stored = firstCtx._storage.get(CACHE_KEY);
  assert(stored && stored.usage && stored.usage.plan === 'Token Pass', 'success should write cache');
  assert(typeof stored.fetchedAt === 'number', 'cache should include fetchedAt');

  for (const failing of [response(500, {}), brokenJsonResponse(200), response(429, {})]) {
    const ctx = createCtx({ cache: structuredClone(stored), response: failing });
    const dsl = await widget(ctx);
    validate(dsl, 'root', 'systemMedium');
    const texts = collectText(dsl);
    assertIncludes(texts, ['缓存', '25.0%'], 'cache fallback');
  }
});

await expect('401/403 do not use cache fallback', async () => {
  const firstCtx = createCtx({ response: response(200, passBody()) });
  await widget(firstCtx);
  const stored = firstCtx._storage.get(CACHE_KEY);

  for (const [status, title] of [[401, 'Key 无效'], [403, '无权读取']]) {
    const texts = collectText(await widget(createCtx({ cache: structuredClone(stored), response: response(status, {}) })));
    assert(texts.some((t) => t.includes(title)), `${status}: expected ${title}`);
    assert(!texts.includes('缓存'), `${status}: should not be marked stale`);
  }
});

await expect('cache older than 7 days is ignored', async () => {
  const firstCtx = createCtx({ response: response(200, passBody()) });
  await widget(firstCtx);
  const stored = firstCtx._storage.get(CACHE_KEY);
  stored.fetchedAt = now - 8 * 86400e3;

  const texts = collectText(
    await widget(
      createCtx({
        cache: stored,
        response: () => {
          throw new Error('offline');
        },
      })
    )
  );
  assertIncludes(texts, ['连接失败'], 'expired cache');
  assert(!texts.includes('缓存'), 'expired cache should not show stale label');
});

await expect('broken storage never breaks the widget', async () => {
  const ctx = createCtx({ response: response(200, passBody()) });
  ctx.storage = {
    getJSON() {
      throw new Error('disk read failed');
    },
    setJSON() {
      throw new Error('disk write failed');
    },
  };
  const dsl = await widget(ctx);
  validate(dsl, 'root', 'systemMedium');
  assertIncludes(collectText(dsl), ['25.0%'], 'broken storage');

  const offline = createCtx({
    response: () => {
      throw new Error('offline');
    },
  });
  offline.storage.getJSON = () => {
    throw new Error('disk read failed');
  };
  const errorDsl = await widget(offline);
  validate(errorDsl, 'root', 'systemMedium');
  assertIncludes(collectText(errorDsl), ['连接失败'], 'broken storage offline');
});

await expect('ctx.storage missing entirely still renders', async () => {
  const ctx = createCtx({ response: response(200, passBody()) });
  delete ctx.storage;
  const dsl = await widget(ctx);
  validate(dsl, 'root', 'systemMedium');
  assertIncludes(collectText(dsl), ['25.0%'], 'no storage');
});

/* ------------------------------------------------------------------ */
/* refreshAfter                                                        */
/* ------------------------------------------------------------------ */

function refreshMinutesOf(dsl) {
  return Math.round((Date.parse(dsl.refreshAfter) - Date.now()) / 60000);
}

await expect('refreshAfter defaults to 15 minutes', async () => {
  const dsl = await widget(createCtx({ response: response(200, passBody()) }));
  const minutes = refreshMinutesOf(dsl);
  assert(minutes >= 14 && minutes <= 15, `default refreshAfter was ${minutes}`);
});

await expect('refreshAfter honours REFRESH_MINUTES', async () => {
  const dsl = await widget(createCtx({ env: { REFRESH_MINUTES: '45' }, response: response(200, passBody()) }));
  const minutes = refreshMinutesOf(dsl);
  assert(minutes >= 44 && minutes <= 45, `refreshAfter was ${minutes}`);
});

await expect('refreshAfter clamps to 15...240 and ignores junk', async () => {
  const low = await widget(createCtx({ env: { REFRESH_MINUTES: '2' }, response: response(200, passBody()) }));
  assert(refreshMinutesOf(low) >= 14 && refreshMinutesOf(low) <= 15, 'low clamp failed');

  const high = await widget(createCtx({ env: { REFRESH_MINUTES: '999' }, response: response(200, passBody()) }));
  assert(refreshMinutesOf(high) >= 239 && refreshMinutesOf(high) <= 240, 'high clamp failed');

  const junk = await widget(createCtx({ env: { REFRESH_MINUTES: 'abc' }, response: response(200, passBody()) }));
  assert(refreshMinutesOf(junk) >= 14 && refreshMinutesOf(junk) <= 15, 'junk should fall back to 15');
});

/* ------------------------------------------------------------------ */
/* Defaults / fatal                                                    */
/* ------------------------------------------------------------------ */

await expect('missing widgetFamily defaults to medium home card', async () => {
  const ctx = createCtx({ response: response(200, passBody()), omitFamily: true });
  const dsl = await widget(ctx);
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['Vercel', 'Token Pass', '5 小时'], 'default family');
});

await expect('null/undefined ctx renders fatal card rather than throwing', async () => {
  for (const ctx of [null, undefined]) {
    const dsl = await widget(ctx);
    validate(dsl, 'root(null-ctx)', 'systemMedium');
    assertIncludes(collectText(dsl), ['脚本运行出错'], 'null ctx');
  }
});

await expect('unexpected exception: renders visible error card (home + lock screens)', async () => {
  function throwingCtx(family) {
    return {
      widgetFamily: family,
      get env() {
        throw new Error('boom');
      },
    };
  }

  const dsl = await widget(throwingCtx('systemMedium'));
  validate(dsl, 'root', 'systemMedium');
  const texts = collectText(dsl);
  assertIncludes(texts, ['脚本运行出错', 'boom'], 'fatal medium');

  for (const family of ['systemSmall', 'accessoryInline', 'accessoryCircular', 'accessoryRectangular']) {
    const lockDsl = await widget(throwingCtx(family));
    validate(lockDsl, `root(fatal/${family})`, family);
    assert(collectText(lockDsl).length > 0, `${family}: empty fatal card`);
  }
});

await expect('http throwing non-Error value still renders network card', async () => {
  const dsl = await widget(
    createCtx({
      response: () => {
        throw 'offline';
      },
    })
  );
  validate(dsl, 'root', 'systemMedium');
  assertIncludes(collectText(dsl), ['连接失败'], 'throw string');
});

for (const result of results) {
  console.log(result.ok ? `PASS  ${result.name}` : `FAIL  ${result.name}\n      ${result.error}`);
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
