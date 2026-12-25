# 旅行闭环 · Travel Loop

> **不是让 AI「编」一份攻略：把真实世界的数据一条条核验后，排成你能用、能改、能记账的行程。**

高德地图核地点和路程、12306 查实时余票、酒店 API 拉当晚房价、小红书按**点赞热度 + 发布时间**筛出近期实测、景区官网确认门票与检修——每一项都带着**来源标签和查询日期**写进同一份 `trip.json`。路上打卡、记实际花销，回来对照预算复盘。开源、本地优先、可自带大模型；不用注册、没有后端、没有统计埋点。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![No Build](https://img.shields.io/badge/build-none-brightgreen)](https://github.com/Fan-1-boop/travel-loop)
[![Vanilla JS](https://img.shields.io/badge/JS-vanilla-f7df1e)](https://github.com/Fan-1-boop/travel-loop)
[![Online Demo](https://img.shields.io/badge/demo-GitHub%20Pages-blue)](https://fan-1-boop.github.io/travel-loop/)
[![BYOK](https://img.shields.io/badge/AI-bring%20your%20own%20key-orange)](#快速启动先跑起来再按需接数据源)

**🔗 在线直接用：[fan-1-boop.github.io/travel-loop](https://fan-1-boop.github.io/travel-loop/)**（首次打开自带一份真实的 6 天示例行程，随便点、随便改）

![首页](docs/screenshot-home.png)

---

## 它和普通的「AI 攻略」差在哪

|  | 普通 AI 攻略 | Travel Loop |
|---|---|---|
| **信息从哪来** | 模型记忆，容易推荐几年前火的店，甚至编出不存在的票价 | **真实数据源逐项核验**：高德 POI + 12306 实时余票 + 酒店实时房价 API + 小红书近期高赞实测 + 官网公告 |
| **新不新** | 不知道是哪年的信息 | 关键信息带**来源标签 + 查询日期**；示例行程标注「查询于 2026-12-05」，需复核的单独列「出发前核验」 |
| **值不值得去** | 只能信模型 | 参考小红书**真实赞数与发布时间**：只留高赞且近期发布的实测，过时、季节不符的剔除 |
| **住哪、多少钱** | 随口推荐一个区域 | 用**酒店实时房价 API** 查具体酒店和当晚价格，再按「交通方便就不必住景区旁」选址，住宿费逐晚进预算 |
| **预算** | 给个模糊总数 | **逐条金额 + 算法依据**（¥122 二等座 × 2、¥50 门票 × 2、¥225 × 5 晚…），分类汇总 + 机动预留，超支结余一目了然 |
| **能不能改** | 生成一段文字，改不动 | 结构化 `trip.json`：每天每项都能编辑；AI 对话改进也要你点「应用到行程」才生效 |
| **路上和回来** | 攻略是攻略，花销是花销 | 打卡 + **实际花费**回填：已记部分对预算算差额，未记部分按预算估算，分类复盘 |

做它的起因很简单：一趟旅行的信息散在五六个地方——小红书收藏夹、聊天记录、备忘录、Excel、截图；做攻略时预算拍脑袋，路上花了多少说不清，回来想复盘也对不上账。Travel Loop 把这些事收进同一份 `trip.json`：**数据来源可追溯、你说了算、预算逐条有依据、路上真的能记账、本地优先不锁定**。

## 攻略里的数据从哪来？

示例行程的 36 个条目不是模型编的，是按下面这套来源一条条查出来、拼成的（查询日期 2026-12-05）：

| 数据源 | 回答什么问题 | 在攻略里留下什么 |
|---|---|---|
| **高德地图 API** | 这个地方真的存在吗？在哪？离地铁多远？人均多少？ | `高德已核验` 标签（示例 8 处）；地址、导航关键词、周边位置；App 里一键跳高德地图 |
| **12306（实时余票）** | 几点有车？还有票吗？票价多少？要坐多久？ | `12306实时·有票` 标签（示例 6 段高铁）；车次、起止时刻、二等座单价、备选车次与官方购票入口 |
| **酒店实时房价 API（RollingGo）** | 那晚住哪、多少钱、位置顺不顺路？ | `RollingGo实时价` 标签（示例 4 晚）；酒店名、地址、每晚价格；住宿预订汇总 |
| **小红书（按热度 + 时效筛选）** | 最近大家真正推荐什么？哪些踩雷？怎么拍、怎么吃、怎么避坑？ | 备选餐厅的「为什么推荐」、机位/美食/路线情报（如南昌 2 篇高赞笔记 1878 赞 / 539 赞 整理成机位、美食、路线）；按赞数排序、优先近期发布（如「12/04 发」的当月市集攻略）；9 个「更多笔记」搜索入口 |
| **景区官网 / 官方公众号 / 官方预约小程序** | 开放时间？门票怎么买？有没有检修、轮休、闭园？ | `官方公告` 标签；门票/索道价格、预约要求、冬季关闭项目（天都峰、西海大峡谷等）、官方购票入口 |

### 怎么保证不是「过期攻略」？

- **查的时候记录日期**：所有实时类信息带查询日期，示例统一标 2026-12-05；容易变的写进「出发前核验」清单。
- **能核验的标来源，核验不了的标「需核验」**：不把估算写成确定事实；每条预算都有算法依据，不是拍脑袋。
- **小红书的双重过滤**：既看热度（赞数、精读多篇），也看发布时间——过季活动、过期优惠直接剔除；与官方公告、票务冲突时以官方为准。
- **结构化交给用户复核**：每条都能在 App 里看到来源标签，能改、能补、能标「标记有误」，旅行中发现问题回来一键回收。
- **示例里的真实分布**：36 个条目中 29 个带金额与计算依据、18 个备选地点；来源标签包括高德已核验 ×8、12306 实时 ×6、RollingGo 实时价 ×4、官方公告 ×2。

> **一个要说清的边界**：高德 / 12306 / 酒店 / 小红书这些实时来源，是在**制作攻略阶段**由 AI Agent（配合仓库里的 Skill）调用核验并写入 `trip.json` 的；App 本身不会在后台自动抓取这些平台。想要更新到当天最新，重新跑一次 Skill 再导入即可；App 内置的 AI 对话负责在你已有行程上修改和问答，未联网核验的内容同样标「需核验」。

---

## 30 秒上手

1. 打开 **[在线版](https://fan-1-boop.github.io/travel-loop/)**，直接能看到示例行程（武汉 → 南昌 → 景德镇 → 黄山·祁门，6 天 5 晚，36 个条目，逐条预算）。
2. 想用自己的行程：首页点 **「＋ 新建行程」**，填目的地、日期、人数、预算；可以勾选「创建后让 AI 生成初版攻略」，也可以空白创建后自己在「每日行程」里加。
3. 想用 AI：右上角 **设置 → 大模型 API**，填自己的模型服务（DeepSeek / 通义 / Kimi / 智谱 / OpenAI / 任意兼容地址），然后到 **AI 助手** 直接说需求。
4. 旅行中打开 **旅途打卡** 勾选、填实际花费；结束后到 **复盘花费** 看差额、导出 Markdown / JSON / PDF。

> 基础功能（多行程、编辑、预算、打卡、记账、导入导出）完全不依赖账号和网络；AI 与云备份都是可选的。

---

## 核心功能

### 1. AI 助手：对话式生成和修改攻略

![AI 助手](docs/screenshot-ai.png)

不是"生成一段文字给你复制"，而是直接改动你行程里的结构化数据：

- 新建时描述需求（"成都 4 天，2 人，预算 3500，想吃小吃、不想早起"），AI 产出完整初版：逐日行程、交通、住宿区域、餐饮、逐条预算、出发清单、城市交通建议。
- 已有行程随时改：*"Day 2 太赶了，换成轻松一点的"*、*"预算压到 3900 以内"*、*"补上每个城市的地铁和共享单车情况"*、*"把滕王阁挪到傍晚看日落"*。
- **改动先确认**：AI 的回答包含一段中文说明 + 一整个最新行程 JSON；App 解析后弹出修改卡片（天数、条目数、逐条测算变化），点 **应用到行程** 才生效，也可以 **忽略** 或继续提意见。不会出现"AI 偷偷把你的行程改坏了"。
- 对话记录随行程保存在本地；发给模型的历史里会自动剥掉旧的大段 JSON，只保留对话结论，省 token 也不容易串台。

### 2. 行前准备：把功课做在前面

![行前准备](docs/screenshot-overview.png)

- **提示与核验**：天气、装备、预约须知、出发前要再确认的清单，每条都能改。示例里每条信息都标了查询日期。
- **逐条预算表**：每个条目有金额、分类（城际交通 / 市内交通 / 门票 / 餐饮 / 住宿 / 机动）和一行**依据**；自动按分类汇总，对比你设的预算上限，明确写出「超出 ¥233」或「结余 ¥120」；机动预留单独列，不混进条目里。
- **城市交通能力**：每个城市的地铁线路与票价、公交、共享单车、打车价位、**学生票政策**（以及它是否只限中小学生），还有「住哪儿」的建议——先看交通再定住宿，交通方便就不必多花钱住景区旁。
- **出发清单**：可勾选的行李/证件清单，带完成进度。
- **要买要订**：车票、门票、住宿等需要提前搞定的事项，带官方购买入口链接。

![预算](docs/screenshot-budget.png)

### 3. 每日行程：完整可编辑

![每日行程](docs/screenshot-plan.png)

- 每天可设标题、日期、主要城市；条目支持 5 种类型：景点 / 餐饮 / 交通 / 住宿 / 提示。
- 每个条目可以写时间、说明、位置搜索词（一键跳高德地图）、备选餐厅（名称 / 地址 / 价格 / 理由）、提示、外部链接、预算、分类、预算依据、标签。
- 任意增删改、上移下移排序；每天自动汇总当天预算。所有内容都可手动改，AI 只是加速器。

### 4. 旅途打卡与记账

![旅途打卡](docs/screenshot-during.png)

- 每个条目一键打卡；填**实际花费**（按 `人数合计` 口径，留空 ≠ 0，表示还没记）、写随手记。
- 遇到和攻略不符的情况（关门、涨价、踩雷）点 **标记有误**，复盘时集中列出，下次不会再被同一条信息坑。
- 顶部实时显示：景点打卡进度、已记实际花费、已记部分相对预算的差额、已填花费的条目数。

### 5. 复盘花费：钱花哪了，一目了然

![复盘花费](docs/screenshot-after.png)

- 口径固定透明：
  - **逐条测算** = 所有条目 `budget` 之和 + 机动预留 `extra` 之和
  - **已记实际** = 所有填了 `actualCost` 的条目之和
  - **已记部分差额** = 已记实际 − 已记条目的原预算
  - **按此推算总花费** = 已记实际 + 未记条目的预算（未记部分按预算估，已记部分用实际值替换）
- 分类对比表；列出哪些有预算的条目还没填实际花费，一键跳去补记；展示「标记有误」的条目。
- 一键导出 **Markdown 行程单**、**trip.json**，或打印 / 存 PDF（内置打印样式）。

### 6. 数据可携带 + 攻略生成 Skill

- 行程数据就是一份 `trip.json`（格式见 [skill/references/trip-json.md](skill/references/trip-json.md)），自由导入导出、复制、分享。
- 仓库自带一个通用 **攻略制作 Skill**（[skill/SKILL.md](skill/SKILL.md)）：把它交给任意支持 Skills 的 AI Agent，它会先和你讨论方案，再联网核验，最后按统一格式产出 `trip.json`——导入 App 就能继续打卡记账。
- 两条路可以混用：Agent 精做 → 导入 App；路上在 App 里用 AI 微调 → 导出再交给 Agent 深改。

---

## 一份靠谱的旅游攻略是怎么做出来的？

Travel Loop 支持两种生产方式，它们产出**同一份 `trip.json`**。

### 路线 A：App 内 AI 对话生成（随手可用）

适合已经在 App 里、想快速出一版草稿或随时微调的时候。核心是四个环节：

1. **把格式约束写进 System Prompt**
   `js/schema.js` 的 `buildSystemPrompt()` 会拼出：行程 JSON 字段说明 + 预算/核验规则 + 当前行程的完整 JSON。模型每轮都看得到"现有行程长什么样、能改哪些字段、必须遵守什么规则"。
2. **要求模型返回"说明 + 完整行程 JSON"**
   Prompt 明确约定：只回答问题时直接回答；需要改行程时，先用几行中文说明改动，再在末尾附一个 ` ```json ` 代码块，内容是**完整的最新行程**（不是 diff）。同时要求：每个花费条目的 `budget` 和 `budgetBasis` 必填；没实际联网核验的信息标「需核验」；不编造精确票价。
3. **流式接收 + 结构化提取**
   浏览器用 `fetch` + `ReadableStream` 直接消费模型的 **SSE 流**，逐字渲染回答；回答结束后 `extractTripJson()` 扫描代码块，找到最后一个包含 `days` 的合法 JSON，再交给 `normalizeTrip()` 做防御式规范化（补默认字段、修 id、丢弃指向已删除条目的打卡记录、保留原有的打卡与对话记录）。
4. **人工确认 + 差异摘要**
   前端计算新版本相对当前行程的变化（天数、条目数、逐条测算金额、预算上限），展示为一张「AI 提交了一版行程修改」卡片；用户点 **应用到行程** 才写回本地存储。AI 永远只提议，不直接落库。

### 路线 B：Skill + 联网 Agent（质量最高）

纯大模型有知识截止和幻觉问题：票价、车次、开放时间、索道检修随时会变。所以仓库提供一个给 AI Agent 用的 Skill，把「怎么做一份靠谱攻略」固化成工作流：

1. **先共创**：补齐出发地、日期、人数、预算、节奏；对城市顺序、住宿位置、景点取舍给 2–3 个方案与代价，让用户选，不单方面拍板。
2. **交通先查再定住宿**：查每个城市的地铁、公交、共享单车、打车价位、学生票适用范围；交通方便就不住景区旁；城际与市内交通费逐项进预算。
3. **逐条预算 + 依据**：每个条目写金额和算法（单价 × 人数、几晚、是否用学生票）；机动预留单独放；确保分项加总等于预算表合计。
4. **真实核验与标注**：Agent 用自己可用的工具（搜索、官方公告/小程序、12306 车次、高德 POI、实时房价查询等）逐项核对；能确认的标「已核验」，确认不了的标「需核验」并写明查询日期，绝不编造。
5. **按统一格式输出 `trip.json`**，导入 Travel Loop 继续编辑、打卡、复盘。

> 仓库里的示例行程（36 个条目、逐条预算、城市交通与清单）就是按这套方法做的，数据查询于 **2026-12-05**，来源包括高德 POI / 12306 车次余票查询 / 实时房价 / 景区官网公告 / 社区实测笔记。票价与开放时间会变，出行前请以官方渠道为准。

---

## 整体架构

```mermaid
flowchart TB
  subgraph CLIENTS["用户入口"]
    BROWSER["浏览器（桌面 / 手机）"]
    AGENT["外部 AI Agent + 攻略 Skill"]
  end

  subgraph APP["Travel Loop Web App · 纯静态，无构建"]
    VIEW["index.html + css/app.css<br/>5 个视图 · 响应式 · 打印样式"]
    MAIN["js/app.js<br/>hash 路由 · 状态 · 全量渲染 · 编辑弹窗 · 对话编排"]
    SCHEMA["js/schema.js<br/>trip.json 规范化 · 预算统计 · AI 提示词 · JSON 抽取 · Markdown 导出"]
    LLM["js/llm.js<br/>OpenAI 兼容客户端 · SSE 流式解析"]
    STORE["js/store.js<br/>localStorage · 设置 · Supabase REST"]
  end

  subgraph EXT["数据与外部服务"]
    LS[("localStorage<br/>每份行程一个 trip.json")]
    MODEL["你自己的大模型服务<br/>DeepSeek / 通义 / Kimi / 智谱 / OpenAI / 自定义"]
    SUPA[("Supabase（可选）<br/>Auth + PostgREST + Postgres RLS")]
    TOOLS["Agent 工具（攻略生产阶段）<br/>高德 API · 12306 余票 · RollingGo 房价 · 小红书 · 官网/搜索"]
  end

  BROWSER --> VIEW --> MAIN
  MAIN --> SCHEMA
  MAIN --> LLM --> MODEL
  MAIN --> STORE --> LS
  STORE -. 可选云备份 .-> SUPA
  AGENT --> TOOLS
  AGENT -- "产出 trip.json" --> VIEW
  STORE -- "导出 / 导入 trip.json" --> AGENT
```

### AI 修改行程的时序

```mermaid
sequenceDiagram
  autonumber
  participant U as 用户
  participant A as App（app.js）
  participant S as schema.js
  participant M as 模型服务（用户自配）
  participant L as localStorage

  U->>A: 在 AI 助手输入需求
  A->>S: buildSystemPrompt(当前行程)
  A->>M: POST /chat/completions（stream: true）
  M-->>A: SSE 增量文本
  A-->>U: 逐字渲染回答
  M-->>A: 末尾输出 ```json 完整行程```
  A->>S: extractTripJson() + normalizeTrip()
  S-->>A: 新行程 + 统计摘要
  A-->>U: 显示「AI 提交了一版行程修改」确认卡
  U->>A: 点击「应用到行程」
  A->>S: 合并 checkins / chat / id 后保存
  A->>L: 写入最新 trip.json
```

### 各模块职责

| 文件 | 职责 |
|---|---|
| `index.html` | 单页入口；只负责按顺序引入脚本和挂载点 |
| `css/app.css` | 全部样式：设计变量、响应式布局、组件、打印样式 |
| `js/schema.js` | 数据模型核心：`normalizeTrip` 防御式规范化；`computeStats` 预算/复盘统计；`extractTripJson` 提取代码块行程；`buildSystemPrompt` / `buildGeneratePrompt` 提示词；`tripToMarkdown` 导出 |
| `js/store.js` | 本地存储 CRUD、首次示例 seeding、设置读写；可选 Supabase 认证与 `trips` 表上传/拉取 |
| `js/llm.js` | 兼容 OpenAI Chat Completions 的请求与 SSE 解析；错误信息中文化；连接测试 |
| `js/app.js` | hash 路由；列表页与行程页 5 个 Tab 的渲染；所有编辑弹窗；打卡/记账/复盘交互；AI 对话状态机（流式、停止、重试、待确认修改） |
| `skill/` | 给外部 AI Agent 的攻略制作 Skill：工作流、JSON 格式说明、完整示例 |
| `supabase/schema.sql` | 可选云备份的建表、索引、GRANT 与行级安全策略（RLS） |

---

## 技术栈与选型

| 层面 | 用了什么 | 为什么这么选 |
|---|---|---|
| 前端 | **原生 HTML / CSS / JavaScript**（async/await、模板字符串、CSS 变量、Grid/Flex），零运行时依赖、无构建步骤 | 双击 `index.html` 就能用，任何静态托管都能部署；十年后没有依赖腐烂问题，fork 门槛最低 |
| 状态与渲染 | 单一 `App` 状态对象 + 全量 `innerHTML` 渲染 + 事件委托；输入类场景做局部 DOM 更新避免丢焦点 | 行程数据量小（KB 级），全量渲染简单可预测，不需要虚拟 DOM |
| 本地持久化 | `localStorage` 存每份行程 JSON、设置、对话；首次打开自动载入示例 | 零后端、断网可用、隐私留在本机 |
| AI 接入 | 浏览器 `fetch` 直连任意 **OpenAI 兼容 Chat Completions** 服务；`ReadableStream` + `TextDecoder` 手写 SSE 解析；`AbortController` 支持停止生成 | 一套协议兼容 DeepSeek / 通义千问 / Kimi / 智谱 / OpenAI 等；无需 SDK 和自建代理；BYOK 不产生服务端成本 |
| 结构化输出可靠性 | 四层防线：**提示词约束**（字段 schema + 规则）→ **代码块提取**（取最后一个含 `days` 的 JSON）→ **防御式规范化**（`normalizeTrip` 补默认、清孤儿数据、保留打卡）→ **人工确认**（改动摘要 + 应用/忽略） | 大模型输出不可控，靠工程手段保证坏输出不会破坏用户已有行程 |
| 云备份（可选） | **Supabase**：Auth 邮箱密码登录 + PostgREST + PostgreSQL `jsonb` + 行级安全（`owner_id = auth.uid()`） | 免费层够个人使用；数据在用户自己的项目里；权限规则用 SQL 写清公开可审计；不使用实时订阅，定位为备份/迁移 |
| 外部攻略生成 | **Agent Skill**（Markdown 工作流 + JSON 规范 + 示例）+ Agent 自带的数据源工具：高德 API（POI / 距离 / 人均）、12306 实时余票、RollingGo 酒店实时房价、小红书笔记（赞数 + 发布时间）、官网公告 | 把联网核验与共创决策交给最擅长用工具的 Agent；App 不承担第三方 API 成本与密钥；核验不了的内容必须标「需核验」 |
| 导出 | `Blob` + `<a download>` 导出 Markdown / JSON；`window.print()` + `@media print` 存 PDF | 不引入 PDF / 打包库 |
| 部署 | GitHub Pages（纯静态） | 免费、公开、零运维 |

---

## `trip.json` 数据模型

一份行程 = 一个 JSON 对象（`schema: 1`）。完整字段说明见 **[skill/references/trip-json.md](skill/references/trip-json.md)**，完整示例见 **[skill/examples/sample-trip.json](skill/examples/sample-trip.json)**。核心结构：

```json
{
  "schema": 1,
  "title": "西安 3 天 2 晚",
  "destination": "西安",
  "people": 2,
  "startDate": "2026-12-26",
  "endDate": "2026-12-28",
  "route": ["西安"],
  "budget": {
    "total": 3000,
    "extra": [{ "id": "x1", "t": "机动", "v": 200, "cat": "misc", "why": "临时打车" }],
    "note": "超支时先砍机动和打车"
  },
  "transit": [{ "city": "西安", "metro": "有 · 多条线路", "logic": "住地铁沿线即可" }],
  "checklist": [{ "id": "c1", "t": "身份证" }],
  "days": [
    {
      "id": "d1", "title": "Day 1 · 城内", "date": "2026-12-26", "city": "西安",
      "items": [
        {
          "id": "i1", "time": "09:00-11:00", "type": "spot", "title": "钟楼",
          "nav": "西安钟楼", "city": "西安", "desc": "地标打卡，登楼需门票。",
          "budget": 60, "costCat": "ticket", "budgetBasis": "门票 ¥30 × 2", "tags": ["需核验"]
        }
      ]
    }
  ],
  "checkins": {}
}
```

- 条目 `type`：`spot` 景点 / `food` 餐饮 / `transit` 交通 / `hotel` 住宿 / `note` 提示。
- `budget`（逐条预算）单位是元、口径为 `people` 人合计；`costCat` 对应 `budget.cats` 中的分类。
- 打卡与记账状态存在 `checkins[itemId] = { checked, note, actualCost, hasIssue }`；`actualCost` 为 `null` 表示未记录，**不等于 0**。
- 条目 `id` 在整份行程内全局唯一（跨天重复会被自动改名）；`links[].u` 只接受 `http(s)://` 与 `mailto:`，其余协议（如 `javascript:`）在规范化与渲染时都会被丢弃。
- 任何字段缺失都会被 `normalizeTrip` 容错补齐，手写一份最小 JSON 也能直接导入。

---

## 快速启动：先跑起来，再按需接数据源

不用一次配齐。App 本身就是完整的本地工具，用哪项能力再配对应的一项即可。

| 想用的能力 | 需要配置什么 | 在哪配置 | 耗时 |
|---|---|---|---|
| 打开就用：多行程、编辑、预算、打卡、记账、复盘、导入导出 | 无需任何配置 | — | 0 分钟 |
| **AI 助手**：对话生成 / 修改当前行程 | 一个大模型 API Key（DeepSeek / 通义 / Kimi / 智谱 / OpenAI 或兼容地址） | App → 设置 → 大模型 API | 约 2 分钟 |
| **用 Skill 生成带实时核验的新攻略** | 高德 Key、酒店 API、12306 / 小红书 Agent 工具（按需） | 你的 AI Agent 平台（MCP / 连接器 / 环境变量） | 约 5–15 分钟 |
| 多设备云备份（可选） | Supabase 项目 URL + anon key | App → 设置 → 云端备份 | 约 5 分钟 |

### 第 0 步：启动 App（10 秒）

- 直接用在线版：**[fan-1-boop.github.io/travel-loop](https://fan-1-boop.github.io/travel-loop/)**
- 或本地运行：

```bash
git clone https://github.com/Fan-1-boop/travel-loop.git
cd travel-loop
python -m http.server 8080   # 打开 http://localhost:8080；也可直接双击 index.html
```

首次打开会自动载入示例行程，先随便点、随便改，不需要登录。所有脚本本地加载，断网也能浏览、编辑、打卡、导出（AI 与云备份除外）。

### 第 1 步：接上自己的大模型（约 2 分钟）

1. 到任一模型服务商申请 API Key。
2. 打开 App 右上角 **设置 → 大模型 API**：选服务商预设（自动带出 Base URL 和模型名）或手填兼容地址，粘贴 API Key，点 **测试连接**，显示「连接成功」后 **保存设置**。

| 服务商 | Base URL | 示例模型 |
|---|---|---|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| 通义千问（阿里云百炼） | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi（月之暗面） | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| 自定义 | 你的兼容地址（`…/v1` 或完整 `…/chat/completions`） | 你的模型名 |

3. 回到行程 → **AI 助手**，发一句「帮我看看这份行程有什么不合理的地方」，能正常回复即配置完成。

> API Key 只存在本机浏览器，由浏览器直连你填的服务地址，不经过任何中间服务器。若提示跨域（CORS）失败，说明该服务不允许浏览器直连，换一个支持的服务或填你自己可控的代理地址即可。

### 第 2 步：配置攻略数据源（可选，用于 Skill 产出「有出处」的攻略）

> 这一层配在你的 AI Agent 里，不在 App 里。流程是：Agent 调用这些工具联网核验 → 按 `trip.json` 格式产出攻略 → 导入 App 打卡记账。哪项没配，就让 Agent 把对应内容标「需核验」，不影响其他部分。

**① 高德地图 API：地点是否存在、地址、距离、人均**

1. 打开 [高德开放平台](https://lbs.amap.com/) 注册 / 登录 → 控制台 → 应用管理 → 我的应用 → **创建新应用** → **添加 Key** → 服务平台选 **Web 服务** → 复制 Key。
2. 在 Agent 里启用地图工具（如高德 MCP），在对应配置中填入这个 Key；若 Agent 支持环境变量，设置 `AMAP_KEY=你的Key`（字段名以你用的工具文档为准）。
3. 验证：让 Agent 查「南昌 滕王阁 到 万寿宫 步行多久」，能返回距离和耗时即成功。

> 个人攻略用量在免费配额内足够，具体配额以高德控制台为准。

**② 12306 实时余票：车次、票价、余票**

1. 不需要注册 Key。在 Agent 中启用 12306 查询 MCP / 连接器（如 `12306-mcp`），或让 Agent 直接打开 12306 官网核对。
2. 验证：「查 12 月 26 日武汉→西安 的高铁，有哪些车次、二等座票价和余票」。
3. 余票是查询时点的快照，下单请以 12306 官方为准；把查询日期写进攻略。

**③ 酒店实时房价 API（RollingGo）：住哪、那晚多少钱**

1. 按 RollingGo 文档或你所用 Agent 平台的连接器说明启用酒店查询服务，填入 API Key / 完成授权。
2. 验证：「查 12 月 26 日西安钟楼附近、2 人 1 晚、¥300 以内的酒店，按价格排序并给地址」。
3. 查到的酒店名和每晚价格会写进住宿预算；**目前是实时查价选店，没有做降价订阅 / 提醒**（列入 Roadmap）。

**④ 小红书：近期实测、热度与避坑**

1. 在支持小红书查询的 Agent 平台启用对应工具（MCP / 连接器，如 x-mcp）；小红书没有公开的通用搜索 API，取决于你的 Agent 平台是否提供该连接器。
2. 验证：「搜最近一个月西安洒金桥的笔记，按赞数排序，列出发布时间和赞数，提炼吃什么、避什么坑」。
3. 要求 Agent：优先近 30–60 天且高赞的笔记，剔除过季活动与过期优惠，和官方 / 票务冲突时以官方为准；控制频率、遵守平台规则。
4. 配不了也可以：让 Agent 用其他来源并标「需核验」，或把几篇笔记链接 / 内容贴给它参考。

**⑤ 官网 / 官方公众号 / 预约小程序：门票、开放时间、检修停运**

1. 无需 Key。给 Agent 开启联网搜索 / 浏览网页能力即可。
2. 让它以景区官网、官方公众号文章、官方预约小程序公告为准，写清购票入口与是否需要预约。
3. 验证：「黄山 12 月索道、天都峰、西海大峡谷开放情况，附官网来源」。

> 攻略里凡是这类信息都带查询日期；出行前仍建议再核一次。

**配好数据源后，装上 Skill 跑第一份攻略（约 2 分钟）**

1. 把仓库的 [`skill/`](skill/) 目录放到 Agent 的技能目录（例如 WorkBuddy / Claude 等支持 Skills 的环境），或把 `skill/SKILL.md` 与 `skill/references/trip-json.md` 交给它，并允许它读取本地文件。
2. 对 Agent 说：「帮我做一份 5 天西安攻略，2 人，总预算 3000，大学生穷游，想吃当地小吃，不早起。先给我两条路线方案对比。」
3. 它会先和你确认方案 → 查城市交通和住宿 → 逐条写预算和依据 → 联网核验并标「已核验 / 需核验」→ 输出 `trip.json`。
4. 打开 App 首页 → **导入 trip.json**，开始编辑、打卡、记账、复盘。

### 第 3 步（可选）：开启云备份

1. [Supabase](https://supabase.com/) 新建免费项目。
2. SQL Editor 执行 [`supabase/schema.sql`](supabase/schema.sql)（建表 + 开启 RLS；主键为 `(owner_id, id)`，旧版按 `id` 单列主键建过表的请按 SQL 文件顶部注释迁移）。
3. Authentication → Providers 启用 Email，并关闭「Confirm email」。
4. App **设置 → 云端备份**填入项目 URL 和 anon public key → 注册 / 登录 → 上传或拉取行程。

> 云同步目前是备份 / 迁移级别：整份行程上传、拉取时同 id 以云端覆盖本地；不是实时多人协作。

### 数据源没配齐会怎样？

| 缺什么 | 影响 | 仍然可用 |
|---|---|---|
| 不配大模型 | App 内 AI 助手不可用 | 全部本地功能、导入 Skill 产出的 `trip.json` |
| 不配高德 | 地点 / 距离 / 人均无法核验 | Agent 凭常识排行程并标「需核验」；App 内地图跳转仍可用 |
| 不配 12306 | 车次余票靠推测或人工去官网查 | 手动填车次票价；打卡记账完全不受影响 |
| 不配酒店 API | 房价只能估算 | 手动填住宿预算 |
| 不配小红书 | 少掉近期实测和热度参考 | 用官方 / 普通搜索来源，标注核验状态 |

### 安全与 Key 管理

- App 里的大模型 Key 存在浏览器 `localStorage`，只发往你填的模型地址。
- 数据源 Key 放在 Agent / 本机环境变量里，不要写进 `trip.json`，也不要提交到 Git（`.gitignore` 已忽略 `.env`）。
- 小红书等社区内容只作个人出行参考，遵守平台条款，不要高频抓取或传播他人隐私内容。

---

## 目录结构

```text
travel-loop/
├── index.html                  单页入口（无构建，按序加载脚本；含 CSP 限制）
├── package.json                仅用于 `npm test`，无运行时依赖
├── css/app.css                 全部样式（含响应式与打印样式）
├── js/
│   ├── schema.js               trip.json 规范化 / 预算统计 / AI 提示词 / JSON 抽取 / Markdown 导出
│   ├── store.js                localStorage 读写 / 设置 / 可选 Supabase 云备份
│   ├── llm.js                  OpenAI 兼容 Chat Completions 客户端（SSE 流式）
│   ├── app.js                  路由 / 页面渲染 / 编辑弹窗 / 打卡记账 / AI 对话编排
│   └── sample.js               首次打开载入的示例行程
├── tests/schema.test.js        核心逻辑测试（node:test，无第三方依赖；`npm test` 或 `node --test`）
├── .github/workflows/ci.yml    CI：语法检查 + 单元测试
├── skill/
│   ├── SKILL.md                攻略制作 Skill（给外部 AI Agent；name 为 travel-loop-guide）
│   ├── references/trip-json.md trip.json 字段规范
│   └── examples/sample-trip.json 完整示例（6 天 36 条目）
├── supabase/schema.sql         可选云备份：建表 + RLS（主键 owner_id + id）
├── docs/                       README 配图
├── README.md
└── LICENSE (MIT)
```

---

## 隐私与边界

- **无后端、无账号、无埋点**：所有行程、对话、设置默认只存在当前浏览器的 `localStorage`。
- **AI**：只有你主动发送对话时，当前行程 JSON 和最近对话才会发给你自己配置的模型服务商；Key 也只会发往你配置的地址。
- **云备份**：完全可选；数据存在你自己的 Supabase 项目里，RLS 保证只有登录本人可见。
- **数据源 Key**：高德 / 酒店 API 等 Key 只配在你的 Agent 或本机环境变量里，不经过本 App；小红书等社区内容仅作个人出行参考，请遵守平台规则。
- 清除浏览器站点数据会丢失本地行程，重要行程请用「导出 trip.json」备份；`localStorage` 容量约 5MB，适合文本型行程。

### 已知限制 / 可以一起做的事

- 暂无照片、语音附件上传。
- 云同步为手动备份/拉取，非实时协作。
- 攻略数据源依赖你所用 Agent 平台提供的工具：高德需 Web 服务 Key、酒店需 RollingGo 服务、小红书需对应 MCP / 连接器，可用性以平台为准；酒店降价订阅 / 提醒尚未内置。
- AI 生成的实时信息（票价、车次、开放时间）可能过时，请以官方渠道为准；要更高质量请走 Skill 路线或出行前再核验。
- 欢迎 PR：新模型预设、更多导出样式（日历 / 地图）、多语言、字段扩展、更好的移动端交互等。请保持「无构建、原生 JS」的定位；改动数据格式时同步更新 `skill/references/trip-json.md` 并保持向下兼容。

---

## License

[MIT](LICENSE)

示例行程数据为 2026-12-05 的查询快照，仅用于展示数据格式与功能；票价、时间、开放情况请以官方最新信息为准。
