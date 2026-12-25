# Vercel Token Pass 用量 · Egern 小组件

在 iPhone / iPad 主屏幕或锁定屏幕查看 Vercel **Token Pass** 的 **5 小时窗口**和**每月额度**；还可以选择常用模型，把额度直接换算成该模型的等值美元。点按小组件会打开 Egern 并刷新数据，不再跳转 Vercel 控制台。

数据来自 Vercel AI Gateway 的额度接口，只读，不会修改任何内容。

<img src="preview.jpeg" width="420" alt="Egern 小组件预览">

> 预览图由本地 DSL 渲染器生成，包含中号 / 小号、浅色 / 深色、Token Pass Plus、无 Pass、额度用尽、缓存、未配置 Key、模型等值折算和锁屏尺寸等状态。真实字体和间距以 iOS 渲染为准。

## 功能

- 两档额度：**5 小时窗口 / 每月**
- 已用百分比 + 进度条，同时显示金额明细：
  - 5 小时：`$0.62 / $1.00`、`$0.38 剩余`
  - 每月：`$1.90 / $5.00`、`$3.10 剩余`
  - 金额行统一左边为「已用 / 总共」，右边为「剩余」；用尽时右边显示「已用尽」
- 颜色随已用比例变化：
  - `< 70%` 绿色
  - `70%–89%` 琥珀色
  - `90%–99%` 红色
  - `≥ 100%` 深红色
- 模块在 Egern 的模块列表中显示 Vercel 图标（`vercel-icon.png`）
- 中号显示每档的重置倒计时；小号在金额下方显示紧凑倒计时与紧凑金额（如 `$1.25/$5.00`）
- **文字自适应布局**：所有文字节点都带 `minScale`，单行文字空间不足时自动缩小而不是被截断；小号使用短模型名与紧凑金额，长模型名（如 DeepSeek 1214）也能完整显示
- **模型等值折算**（`TOKEN_PASS_MODEL` 下拉框）：覆盖 Vercel 官方 9 个热门模型（GLM 5.3、GLM 5.4、GLM 5.3 Flash、Kimi K3、Kimi K3.1 Pro、Amazon Ergo 1.0、DeepSeek V4.1 Flash 三个版本；DeepSeek 提供闲时 / 峰时两种查看口径，共 12 个模型选项）；选中后卡片上的金额全部替换为该模型的等值美元，百分比、进度条和倒计时保持不变；选「不折算」或不设置时显示原始额度
- **Token Pass / Token Pass Plus** 自动识别：只有每月额度、没有 5 小时窗口的版本显示为 Plus，并按 Plus 的额度自动折算，包括首月按天折算后低于 `$15` 的情况；Plus 不显示 5 小时行
- **没有生效中的 Token Pass** 时，卡片改为显示 **AI Gateway 余额**（余额为 `$0.00` 也照常显示）；有 Pass 时不显示余额
- 月度额度用尽时自动隐藏没有意义的 5 小时行
- **百分比精度**：≥1% 按整数截断，与控制台一致（如 `11.98%` 显示 `11%`，`37.5%` 显示 `37%`）；小于 1% 时保留两位小数（如 `0.55%`、`0.11%`）；大于 0 且小于 0.01% 显示 `<0.01%`，不会四舍五入成 `0%`；锁屏圆形同样处理
- 5 小时窗口尚未开始（`used` 为 `0` 且没有开始 / 重置时间）时显示 `0%` 和「空闲」
- 请求失败时回退到最近一次成功数据，并标注「缓存」（最多 7 天）
- 缺 Key、Key 无效、Key 类型不对、接口变化、限流、网络失败都有对应提示
- 附赠锁屏尺寸：`inline` / `circular` / `rectangular`
- 点按小组件不会打开网页，而是打开 Egern 并重新读取最新额度（卡片底部提示「点按刷新数据」）
- 默认每 15 分钟请求一次（可配置；iOS 可能进一步推迟）

## 环境要求

- Egern，且版本支持自定义小组件
- 一个 Vercel 账号
- 标准 **Vercel AI Gateway API Key**（不是 Token Pass 专属 Key，原因见下）

## 获取 API Key

1. 打开 <https://vercel.com/>
2. 进入 **API Keys**，创建一个 AI Gateway API Key 并复制

关于 Key 类型：

- 脚本读取的是 `GET /v1/credits`，需要**标准 AI Gateway API Key**（能访问 AI Gateway 账户额度）
- Vercel 的 **Token Pass 专属 Key** 只能调用部分模型，读取额度接口会返回 `403`，卡片会提示「无权读取」
- Token Pass 的额度限制同样作用于标准 AI Gateway Key；超过限制后会回退到 AI Gateway 余额，属于 Vercel 的正常行为

Token Pass 规则参考官方文档：<https://vercel.com/docs/ai-gateway/token-pass>。简单说：

- Token Pass `$5 / 月`：5 小时窗口上限为月度额度的 20%（即 `$1.00`），首次请求后开始计时
- Token Pass Plus `$20 / 月`：没有 5 小时窗口，只有每月额度；订阅首月的首个账单周期会按剩余天数折算额度
- 两种订阅都可在 Hobby 和 Pro 团队上购买，账单按团队共享
- 未用完的额度在账单周期结束时过期

Token Pass 和 Token Pass Plus 都是**每团队一个共享的每月额度**，不是按模型分开的钱包。每次请求按「模型标价 × 当前档位倍率」计入同一个共享月度额度；控制台 Token Pass 页的「每月额度」百分比，就是已消耗的共享额度占当月授予额度的比例。

> 以下换算来自 Vercel 官方文档 [Token Pass](https://vercel.com/docs/ai-gateway/token-pass)（文档更新于 2026-12-17）：`token_pass` 额度接口文档把 `token_pass.remaining` 定义为当月剩余 Token Pass 额度，把顶层 `total_used` 定义为「累计至今已用额度」（不是当月已用）。

同一份额度用在支持的热门模型上，相当于多少**标价用量**如下：

| 模型 | Token Pass `$5` | Token Pass Plus `$20` |
| --- | --- | --- |
| GLM 5.3 | `$100` | `$200` |
| GLM 5.4 | `$75` | `$150` |
| GLM 5.3 Flash | `$25` | `$50` |
| Kimi K3、Kimi K3.1 Pro | `$25` | `$50` |
| Amazon Ergo 1.0 | `$25` | `$50` |
| DeepSeek V4.1 Flash（含 1017 / 1214，闲时） | `$50` | `$100` |
| DeepSeek V4.1 Flash（峰时等价对比） | `$100` | `$200` |

DeepSeek 的峰谷要注意：Vercel Token Pass 对 DeepSeek 全天按 DeepSeek 的**闲时标价**计费，不叠加峰时 2 倍价；直接连 DeepSeek API 时，工作日 `01:00–04:00` 和 `06:00–10:00 UTC`（不含中国法定节假日）为峰时，价格翻倍。因此：

- 下拉框里的 **DeepSeek V4.1 Flash …（闲时）** 是 Token Pass 实际计费口径：Token Pass 等值 `$50`、Plus 等值 `$100`
- 下拉框里的 **DeepSeek V4.1 Flash …（峰时）** 是按直连 DeepSeek 峰时 2 倍标价做的等价对比：Token Pass 等值 `$100`、Plus 等值 `$200`
- 旧配置里不带「闲时 / 峰时」的 DeepSeek 模型名兼容映射到**闲时**

消耗速度可以用倍率理解：GLM 5.3 在 Token Pass 上是 20 倍（`$1` 标价消耗 `$5 × 1/100 = $0.05` 共享额度），DeepSeek 闲时是 10 倍（`$1` 标价消耗 `$0.10`），GLM 5.4 是 15 倍（`$1` 标价消耗 `$0.0667`），Kimi / Ergo / GLM 5.3 Flash 是 5 倍（`$1` 标价消耗 `$0.20`）；Plus 的倍率是 Token Pass 的一半。

例如 Token Pass 已用 `$1.25`、剩余 `$3.75`（占满月 `$5` 的 75%）：选 GLM 5.3 时显示 `$25.00 / $100.00` 和 `$75.00 剩余`；选 GLM 5.4 时显示 `$18.75 / $75.00` 和 `$56.25 剩余`；选 DeepSeek V4.1 Flash（闲时）时显示 `$12.50 / $50.00` 和 `$37.50 剩余`。5 小时窗口同样按所选模型折算。Plus 的满月等值额度是 Token Pass 的两倍，但它每月付 `$20`，所以同样百分比下换算倍数只有 Token Pass 的一半。

Key 只放在 Egern 的 Env 中，**不要**写进脚本文件，也不要把带 Key 的截图或配置发到公开仓库。

## 安装（模块方式）

Egern 的模块 YAML 可以同时声明 `scriptings` 和 `widgets`。本仓库的模块文件已经写好真实 Raw 地址，直接添加模块即可。

### 1. 添加模块

1. Egern → **工具** → **模块** → 右上角 **+**
2. 填入模块 Raw 地址（启用后模块列表会显示 Vercel 图标，图标由模块 YAML 的 `icon` 字段指向本仓库的 `vercel-icon.png`）：

   ```text
   https://raw.githubusercontent.com/usxs/egern-vercel-token-pass/main/vercel-token-pass.module.yaml
   ```

3. 保存并确认模块是**启用**状态

模块文件里已经声明：

```yaml
scriptings:
  - generic:
      name: "vercel-token-pass-usage"
      script_url: "https://raw.githubusercontent.com/usxs/egern-vercel-token-pass/main/vercel-token-pass-usage.js"
widgets:
  - name: "Vercel Token Pass"
    script_name: "vercel-token-pass-usage"
```

如果你直接改主配置 YAML，等价写法是：

```yaml
modules:
  - url: "https://raw.githubusercontent.com/usxs/egern-vercel-token-pass/main/vercel-token-pass.module.yaml"
    enabled: true
    env:
      VERCEL_AI_GATEWAY_API_KEY: "你的 Key"
```

不要把带 Key 的主配置提交到公开仓库。

### 2. 配置 Env

打开刚添加的模块，在 **Env / 环境变量** 区域添加：

| 变量 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `VERCEL_AI_GATEWAY_API_KEY` | 是 | — | 标准 Vercel AI Gateway API Key |
| `TOKEN_PASS_MODEL` | 否 | `不折算` | 等值折算模型；模块会渲染成下拉选择框，可选「不折算」或 9 个官方热门模型（DeepSeek 分闲时 / 峰时两种口径，共 12 个模型选项） |
| `REFRESH_MINUTES` | 否 | `15` | 刷新间隔，范围 15–240 分钟 |
| `VERCEL_CREDITS_URL` | 否 | 自动 | 额度接口地址，仅在接口变化时覆盖 |

> 不再提供 Vercel 范围配置，小组件也不会绑定任何跳转 URL。点按小组件会打开 Egern 并触发重新读取额度；无论是否设置模型折算，页面都不会跳到 Vercel 控制台。

至少添加：

```text
VERCEL_AI_GATEWAY_API_KEY = 你的 Key
```

优先级：模块 Env > 小组件 Env > 脚本 Env。建议直接填在模块 Env，所有尺寸共用。

模块 YAML 已包含 `env_schema`，Egern 会据此自动生成环境变量输入框和 `TOKEN_PASS_MODEL` 下拉框；直接改主配置 YAML 时，在 `env` 下写模型名称即可：

```yaml
env:
  VERCEL_AI_GATEWAY_API_KEY: "你的 Key"
  TOKEN_PASS_MODEL: "DeepSeek V4.1 Flash（闲时）"
```

如果你的 Egern 版本没有显示下拉框，手动添加 `TOKEN_PASS_MODEL`，值填下面列表里的模型全名或 ID；留空、填 `不折算` 或填了无法识别的值都会回到原始额度显示。

### 3. 添加模块小组件

1. 打开底部 **分析** 标签页
2. 点左上角按钮进入 **小组件画廊**
3. 找到 **「模块小组件」** 区域
4. 添加 `Vercel Token Pass`

注意：它不会出现在「脚本」下拉框里。模块小组件和手动创建的 generic 脚本是两个列表。

如果「模块小组件」里没有：

- 确认模块已经启用
- 确认模块 YAML 的 Raw 地址能打开
- 确认 YAML 里同时有 `scriptings` 和 `widgets`
- 确认 `widgets[].script_name` 与 `scriptings[].generic.name` 完全一致
- 如果之前手动建过同名脚本或小组件，先删除，避免重名冲突
- 改完后彻底退出 Egern 再打开

### 4. 添加到主屏幕

1. 长按主屏幕空白处 → 左上角 **+**
2. 搜索 `Egern`
3. 选择 **中号** 或 **小号**
4. 添加后长按小组件 → **编辑小组件** → 选择 `Vercel Token Pass`

### 5. 锁定屏幕（可选）

在锁屏编辑界面添加 Egern 小组件，选择：

- **内联**：`Token Pass 62% / 38%`；Plus 显示 `Token Pass+ 37%`；无 Pass 显示 `无 Token Pass · 余额 $38.57`
- **圆形**：显示已用比例最高的一档（5 小时优先于每月）；无 Pass 时显示 AI Gateway 余额
- **矩形**：显示两档百分比和重置倒计时；Plus 只显示每月并注明「无 5 小时限制」

> 为什么不要手动加脚本：模块方式不会把 `generic` 脚本放进脚本下拉框，而是把 `widgets` 里的条目放进「模块小组件」。安装模块即可，不需要再手动创建脚本。

## 配置项

### `VERCEL_AI_GATEWAY_API_KEY`

必填。标准 AI Gateway API Key。脚本会去掉首尾空格后以 `Authorization: Bearer <Key>` 发送。

### `TOKEN_PASS_MODEL`

默认 `不折算`。选择某个模型后，卡片上的额度金额会按该模型换算成等值美元，百分比、进度条和重置倒计时不变：

```text
所选模型等值美元 = 原始美元 × 满月等值额度 ÷ 满月价格
```

- Token Pass：满月价格 `$5`，例如 GLM 5.3 的满月等值额度为 `$100`，换算倍率是 20 倍；GLM 5.4 为 `$75`（15 倍）；DeepSeek 闲时为 `$50`（10 倍）、峰时对比为 `$100`（20 倍）
- Token Pass Plus：满月价格 `$20`，满月等值额度是 Token Pass 的两倍（GLM 5.3 为 `$200`，GLM 5.4 为 `$150`，DeepSeek 闲时为 `$100`、峰时对比为 `$200`），换算倍率是 Token Pass 的一半
- 5 小时窗口金额、每月已用 / 剩余 / 授予金额、旧格式的剩余金额都会一起折算
- 没有生效中的 Token Pass 时显示的 AI Gateway 余额不会折算
- 中号底部显示完整模型名（`按 DeepSeek V4.1 Flash 1214（闲时） 等值折算`）；小号底部使用短模型名（`按 DeepSeek 1214 闲时 折算`），并配合 `minScale` 保证单行完整显示

下拉选项（官方 9 个模型 ID；DeepSeek 三个版本各提供闲时 / 峰时，共 12 个模型选项，另加默认的「不折算」）：

| 显示名称 | 模型 ID | Token Pass 满月等值 | Plus 满月等值 |
| --- | --- | --- | --- |
| GLM 5.3 | `zai/glm-5.3` | `$100` | `$200` |
| GLM 5.4 | `zai/glm-5.4` | `$75` | `$150` |
| GLM 5.3 Flash | `zai/glm-5.3-flash` | `$25` | `$50` |
| Kimi K3 | `moonshotai/kimi-k3` | `$25` | `$50` |
| Kimi K3.1 Pro | `moonshotai/kimi-k3.1-pro` | `$25` | `$50` |
| DeepSeek V4.1 Flash（闲时） | `deepseek/deepseek-v4.1-flash` | `$50` | `$100` |
| DeepSeek V4.1 Flash（峰时） | `deepseek/deepseek-v4.1-flash` | `$100` | `$200` |
| DeepSeek V4.1 Flash 1017（闲时） | `deepseek/deepseek-v4.1-flash-1017` | `$50` | `$100` |
| DeepSeek V4.1 Flash 1017（峰时） | `deepseek/deepseek-v4.1-flash-1017` | `$100` | `$200` |
| DeepSeek V4.1 Flash 1214（闲时） | `deepseek/deepseek-v4.1-flash-1214` | `$50` | `$100` |
| DeepSeek V4.1 Flash 1214（峰时） | `deepseek/deepseek-v4.1-flash-1214` | `$100` | `$200` |
| Amazon Ergo 1.0 | `amazon/ergo-1.0` | `$25` | `$50` |

> 不带「闲时 / 峰时」后缀的旧 DeepSeek 名称（如 `DeepSeek V4.1 Flash`）及模型 ID 仍映射到闲时口径。Vercel 可能在新账单周期调整热门模型与倍率，以官方文档和你控制台显示为准。

### `REFRESH_MINUTES`

默认 `15`，最小 `15`，最大 `240`，非法值回退到 `15`。额度变化后小组件最多可能滞后一个刷新周期，给 5 小时窗口或月度用量留出更及时的刷新机会。

脚本通过 DSL 的 `refreshAfter` 向 iOS 建议下次刷新时间；iOS 会根据电量、使用习惯和刷新预算决定实际时间，可能晚于这个值。

点按小组件不会打开外部页面：根节点和所有子节点都没有 `url` 字段，点按后会打开 Egern，由 Egern 重新执行小组件脚本读取最新数据。受 iOS 小组件机制限制，Egern DSL 没有单独的“原地刷新”回调，实际刷新时机仍由 Egern 和系统决定；卡片上的错误 / 无 Pass 提示文字会显示「点按刷新数据」。

### `VERCEL_CREDITS_URL`

默认使用：

```text
https://ai-gateway.vercel.sh/v1/credits
```

如果 Vercel 以后修改接口，可以在这里填新地址，无需改脚本。

## 数据与缓存

请求：

```http
GET https://ai-gateway.vercel.sh/v1/credits
Authorization: Bearer <VERCEL_AI_GATEWAY_API_KEY>
Accept: application/json
```

返回结构（示例）：

```json
{
  "balance": "38.57",
  "total_used": "1.90",
  "token_pass": {
    "granted": "5.00",
    "remaining": "3.10",
    "resets_at": "2027-01-14T00:00:00.000Z",
    "window": {
      "limit": "1.00",
      "used": "0.62",
      "started_at": "2026-12-23T18:30:00.000Z",
      "resets_at": "2026-12-23T22:45:00.000Z"
    }
  }
}
```

计算方式（以 Vercel 官方 `/v1/credits` API 文档的 Credits 字段说明为准）：

- **5 小时已用** = `window.used / window.limit`（只对 Token Pass 存在）
- **每月已用（正常口径）** = `(token_pass.granted - token_pass.remaining) / token_pass.granted`，结果限制在 `0–100%`。官方文档把 `token_pass.remaining` 定义为当月剩余 Token Pass 额度；Vercel 控制台、Vercel Labs `fx` 以及其他 Token Pass 客户端都用这组 `granted / remaining` 账本计算月度百分比
- **`total_used` 的定位**：官方文档把它定义为「累计至今已用额度（Total credits used to date）」，不是当月 Token Pass 已用额度，正常响应不会拿它当每月分母；`total_used` 缺失、为负、非法或小于当月已用金额时也不影响上面的 `granted - remaining` 结果
- **实测异常兜底**：有些线上响应会把 `remaining` 报成「只扣掉当前 5 小时窗口消耗」的值，即 `granted - remaining` 恰好等于 `window.used`，而同时 `total_used` 已经大于这个数并与控制台月度百分比吻合。只有当脚本确认出现这一精确矛盾（`window.used > 0`、`|granted - remaining - window.used| <= 1e-6 × max(1, window.used)`，且合法 `total_used` 严格大于 `granted - remaining`）时，才改用 `min(total_used, granted)` 作为每月已用金额；其余情况一律使用 `granted - remaining`。这条兜底只针对该可复现的接口不一致，不是常规公式
  - 用户上报的样例：`granted = 5`、`remaining = 4.9944786536`、`window.used = 0.0055213464`、`total_used = 0.598971087`。`granted - remaining` 恰好等于 `window.used`，于是触发兜底：`0.598971087 / 5 = 11.979%`，卡片与控制台一样显示整数 `11%`（之前显示 `12%` / `12.2%` 是因为用了四舍五入以及 `total_used` 刷新时间差）；金额行显示 `$0.60 / $5.00`、`$4.40 剩余`；折算 DeepSeek 闲时后为 `$5.99 / $50.00`、`$44.01 剩余`
- 金额与百分比使用同一份计算出的「每月已用」；正常情况下 `remaining <= 0`，或兜底时 `total_used` 达到 / 超过 `granted`，都视为月度已用尽（100% /「已用尽」，并隐藏 5 小时行）
- **百分比显示**：≥1% 用 `Math.floor` 取整，与 Vercel 控制台一致（`11.979% -> 11%`、`37.5% -> 37%`、`99.99% -> 99%`），达到 100% 封顶为 `100%`；小于 1% 保留两位小数（`0.55%`、`0.11%`）；大于 0 且小于 0.01% 显示 `<0.01%`
- 百分比是**已用**而不是剩余；超过 100% 按 100% 显示
- 接口里的金额是字符串，脚本会严格校验后转成数字
- `token_pass.window` 为 `null` 且 `granted > 0` 时识别为 **Token Pass Plus**；标准 Token Pass 始终返回窗口对象，因此这也适用于首月按天折算后 `granted` 低于 `$15` 的 Plus
- `token_pass` 为 `null`，或不存在但存在 `balance` 时识别为**没有生效中的 Token Pass**，显示 `balance`
- 响应没有 `granted` 时（旧格式或字段缺失），每月只显示 `remaining` 金额，不画进度条；注意 `token_pass.window === null` 且缺少 `granted` 时会被当作旧版 Token Pass，而不是 Plus
- 5 小时窗口对象缺失或字段非法导致无法解析时按「接口已变化」处理，避免展示错误数值
- 设置了 `TOKEN_PASS_MODEL` 时，金额按 `原始金额 × 模型满月等值额度 ÷ 满月价格` 折算：Token Pass 除以 `5`，Plus 除以 `20`（即 Token Pass 倍率为等值额度 ÷ 5，Plus 为等值额度 ÷ 10）；百分比仍由原始金额计算
- 成功数据缓存 7 天，用于网络错误、超时、`429`、`5xx`、接口结构不符时显示「缓存」
- `401` / `403` / `404` / 其他 `4xx` 不使用缓存回退，直接显示对应错误
- Key 只发送给 `ai-gateway.vercel.sh`（或你设置的 `VERCEL_CREDITS_URL`）；脚本没有其他网络请求，也不会上报使用数据

## 错误排查

| 卡片 | 原因 | 处理 |
| --- | --- | --- |
| 需要 API Key | Env 中没有 Key | 在模块或小组件 Env 中添加 `VERCEL_AI_GATEWAY_API_KEY`，保存后重新打开小组件 |
| Key 无效 | `401` | 重新复制 Key；确认没有多余空格或换行 |
| 无权读取 | `403` | 最常见的是用了 Token Pass 专属 Key；换成标准 AI Gateway API Key。若仍失败，检查 Key 权限和 Team 成员权限 |
| 接口不可用 | `404` | Vercel 可能调整了地址；用 `VERCEL_CREDITS_URL` 覆盖 |
| 接口已变化 | 响应不是 JSON，或字段结构不符 | 等待脚本更新；或确认 `VERCEL_CREDITS_URL` 指向的是额度接口 |
| 查询太频繁 | `429` | 等待下一次刷新；把 `REFRESH_MINUTES` 调大一些 |
| 服务不可用 | `5xx` | Vercel 服务异常；有缓存时显示「缓存」，稍后自动重试 |
| 连接失败 / 显示缓存 | 网络错误、超时、`5xx` | 检查网络或代理；有缓存时会显示最近一次成功数据并标注「缓存」 |
| 一直不刷新 | iOS 小组件刷新预算 | 点按小组件打开 Egern 触发一次；删除后重新添加小组件；确认 `REFRESH_MINUTES` |
| 卡片空白 | 多见于改了脚本地址或模块缓存了旧脚本 | 浏览器打开 `script_url`，确认首行是 `export default async function` 而不是 `<!DOCTYPE html>`；删除模块重新添加 |
| 模块小组件不显示 | 模块未启用、YAML 不完整或 `script_url` 404 | 浏览器打开模块 YAML 和 JS 的 Raw 地址；确认 `widgets` 里的 `script_name` 与 `generic.name` 一致；重新启用模块 |

如果名称已经出现在「模块小组件」里，说明 YAML 的 `widgets` 已被解析；此时卡片空白基本只剩脚本加载问题。按顺序检查：

1. 在 Safari 打开模块 YAML 里的 `script_url`，应当直接显示 JavaScript 源码；如果显示 GitHub 页面、404 或登录页，Egern 也加载不到。
2. 确认仓库是公开的，并且分支名（`main`）、文件名大小写完全一致。
3. 改完 URL 后，在 Egern 里删除旧模块再重新添加；只点“更新”有时仍会用到缓存。
4. 主屏幕上的旧小组件也删除后重新添加。
5. 脚本已加兜底：如果是脚本运行时报错，卡片会显示「脚本运行出错」和错误信息，而不是纯空白；把这段文字发来即可定位。

模块里把 generic 脚本超时设为 20 秒，脚本内部 HTTP 超时是 8 秒。如果网络经常很慢，可以把模块 YAML 里的 `timeout` 调大，不需要改脚本。

换算后的金额是所选模型的**等值额度**，用于估算该模型还能用多少，不代表 API 返回值直接变成了该模型的 token 数；实际消耗还受输入、缓存输入和输出 token 的各自单价影响。

## 显示规则与自定义

- 脚本顶部的 `COLOR` 是浅色 / 深色配色
- `toneOf()` 是颜色阈值（`70` / `90` / `100`）
- 档位名称在 `parseCredits()` 里（`5 小时` / `每月`）
- 模型列表、短名称、别名和满月等值额度在脚本顶部的 `MODELS` 里；DeepSeek 每个模型 ID 有「闲时 / 峰时」两条，旧名称放在 `aliases` 中；修改或增删模型时，同步更新模块 YAML 的 `TOKEN_PASS_MODEL.options`
- 每月已用口径在 `parseCredits()` 里：默认 `granted - remaining`，只有检测到窗口绑定异常且 `total_used` 更大时才兜底到 `total_used`；百分比格式在 `formatPercentValue()` / `formatCircularPercent()` 里，≥1% 用 `Math.floor` 截断
- 版本识别也在 `parseCredits()` 里：有 5 小时窗口是 Token Pass，无窗口且有正数 `granted` 是 Token Pass Plus
- 文案自适应：`text()` 默认写入 `minScale`（单行 `0.78`，多行 `0.9`），个别紧凑位置显式指定更小值；小号金额由 `amountLeft(..., true)` 走紧凑格式（`已用/总共`），中号右侧由 `amountRight()` 显示剩余金额或「已用尽」
- 错误文案在 `ERROR_META`
- 改刷新：优先用 `REFRESH_MINUTES`，不要直接改脚本里的默认值
- 不要在任何 DSL 节点上加 `url` 字段，否则点按小组件会重新变成跳转网页
- 不要改字段名（`total_used` / `token_pass` / `granted` / `remaining` / `window` / `limit` / `used`），它们对应接口结构
- 缓存键为 `vercel_token_pass_snapshot_v2`；以后若改变缓存数据结构，记得同步升级脚本、测试和预览里的版本号，让旧缓存自动失效

脚本对 `systemLarge` 等其他主屏幕尺寸会沿用中号布局，不推荐使用；主屏幕建议选 **中号** 或 **小号**。

## 开发与测试

需要 Node.js 18+，无第三方依赖。

```bash
# DSL 逻辑测试（mock ctx，不联网）
node test/run.mjs

# 生成 HTML 预览（内置 minScale 模拟与溢出审计）
node test/preview.mjs
# 打开 test/preview.html
```

预览页加载后会模拟 Egern / SwiftUI 的 `minScale` 自动缩放，并检查每个文本节点是否超出所在小组件或其父容器；审计结果写入 `document.title`（`高度|问题数`）和 `body[data-layout-issues]`。当前预览的审计结果为 `0` 个溢出。

当前测试覆盖（57 项）：

- 六种尺寸 × 全部 fixture 都生成合法 DSL，且文本中没有 `NaN` / `undefined`；每个文字节点都必须带合法的 `minScale`
- 任何状态、任何尺寸下所有 DSL 节点都不能带 `url`，错误 / 无 Pass 文案提示「点按刷新数据」
- 小号紧凑金额（`$1.25/$5.00`、`$25.00/$100.00`）与短模型名（`按 DeepSeek 1214 闲时 折算`）不会重复金额或截断
- 5 小时与每月百分比、金额明细（左列已用/总共、右列剩余）、重置倒计时格式、空闲窗口、超限截断、整百分比截断与小额两位小数
- 月度已用默认按官方账本 `granted - remaining` 计算：`total_used` 更大但 `remaining` 不是窗口绑定值时仍以 `remaining` 为准；只有用户上报数据那种 `granted - remaining === window.used` 且 `total_used` 更大的矛盾响应才兜底到 `total_used`
- 用户上报的 `total_used = 0.598971087`、`remaining = 4.9944786536`、`window.used = 0.0055213464` 数据在中号显示 5 小时 `0.55%`、每月 `11%`（折算 DeepSeek 闲时后为 `$5.99 / $50.00`）
- `total_used` 达到或超过 `granted` 的窗口绑定异常隐藏 5 小时并显示 `100%` /「已用尽」；`total_used` 缺失、非法、更小或响应正常时不改变 `granted - remaining`，不产生 `NaN`
- 小额用量百分比不归零：用户上报的 `0.0055213464 / 5` 数据在仅有窗口消耗时显示 `0.55%` / `0.11%`（折算 DeepSeek 后金额为 `$0.06`），低于 `0.01%` 的正值显示 `<0.01%`
- Token Pass / Token Pass Plus 自动识别（包括每月额度被按天折算后低于 `$15` 的 Plus）与 Plus 的额度倍率
- 模型等值折算：Token Pass、Plus、按天折算、全部 12 个模型选项、GLM 5.4、DeepSeek 闲时 / 峰时、按名称 / ID / 短 ID / 旧别名匹配、非法值回退「不折算」、旧格式主屏幕与锁屏、无 Pass 余额不折算
- 模型折算脚注与上方金额之间保留明显间距（中号 8、小号 10；Plus 等带附加说明时中号 6、小号 5）
- 模块 YAML 的 `icon` 指向仓库托管的 Vercel 图标，且 PNG 文件有效
- 模块 YAML 的 `env_schema` 下拉选项与脚本 12 个模型选项一致，并确认已移除 Vercel 范围配置
- 额度用尽（`remaining` 为 0 或负数，或窗口绑定异常下 `total_used >= granted`）隐藏 5 小时行
- 无 Pass 时显示余额（含 `$0.00`、余额缺失、`token_pass` 缺失）
- 旧格式（无 `granted`）、月度缺失警告、非法字段不产生 `NaN`
- 缺 Key、`401` / `403` / `404` / `429` / `5xx` / 非 JSON 的卡片映射
- 请求地址、Bearer Key 去空格、Accept 头、超时和 `VERCEL_CREDITS_URL` 覆盖
- 缓存回退（网络、`5xx`、`429`、`bad_shape`）、7 天过期、`401` / `403` 不回退、存储异常
- `refreshAfter` 默认值、`REFRESH_MINUTES` 与上下限
- 缺少 `widgetFamily`、`null` ctx、脚本抛异常时的兜底卡片

## 文件

```text
egern-vercel-token-pass/
├── vercel-token-pass.module.yaml  # 模块定义：icon + scriptings + widgets + env_schema
├── vercel-token-pass-usage.js     # 小组件脚本（由模块引用）
├── vercel-icon.png                # 模块列表图标（Vercel 图标）
├── README.md                      # 本文件
├── LICENSE                        # MIT
├── preview.jpeg                   # 预览截图
└── test/
    ├── run.mjs                    # Node mock 测试
    ├── preview.mjs                # DSL → HTML 预览生成器
    └── preview.html               # 生成的预览页
```

## 说明

- 额度接口来自 Vercel AI Gateway，不是公开稳定 API，字段和地址可能变化；脚本已做结构校验和错误卡片兜底。
- Token Pass 的具体定价、窗口规则和 Key 权限以 Vercel 官方文档和控制台为准。
- 本项目与 Vercel 官方无关，仅用于读取自己的额度。
