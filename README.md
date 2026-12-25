# 旅行闭环 · Travel Loop

**把一趟旅行做成完整闭环的开源 Web App：让 AI 帮你出攻略 → 自己动手改 → 路上打卡、记实际花费 → 回来对比预算复盘。**

不绑定任何账号和后端：默认纯本地运行，数据存在你自己的浏览器里；想多设备备份可以接自己的 Supabase；AI 用你自己的大模型 API Key（BYOK）。也可以配合仓库里的 [攻略生成 Skill](skill/SKILL.md)，让任意 AI Agent 联网核验后产出 `trip.json` 再导入。

![首页](docs/screenshot-home.png)

## 它能做什么

- **多行程管理**：新建 / 导入 / 复制 / 删除 / 导出；首次打开带一份真实的示例行程（武汉 → 南昌 → 景德镇 → 黄山·祁门 6 天 5 晚，36 个条目）。
- **AI 对话式做攻略**：接自己的大模型，在对话里说需求（"改去西安 2 天、预算 2000"、"Day 2 太赶了"、"补上城市交通"）。AI 每次给出修改后的完整行程，**先展示摘要给你确认，点「应用到行程」才会生效**，不会偷偷覆盖。
- **完整的行程编辑**：每一天、每个条目（景点 / 餐饮 / 交通 / 住宿 / 提示）都能增删改、排序；条目支持时间、位置导航、备选餐厅、提示、外部链接、逐条预算与依据。
- **行前准备**：提示与核验记录、逐条预算表（按分类汇总 + 机动预留）、出发清单、要买要订（附官方入口）、城市交通能力（地铁 / 公交 / 单车 / 打车 / 学生票 / 住哪建议）。
- **旅途打卡记账**：逐条勾选打卡、填实际花费（按人数合计）、随手记、"标记有误"；实时汇总已记差额。
- **复盘花费**：逐条测算 vs 已记实际 vs 按预算估算总花费；分类对比；未记条目提醒；标记有误回收；一键导出 Markdown 行程单 / `trip.json` / 打印存 PDF。
- **数据可携带**：`trip.json` 是公开的纯 JSON 格式，导出后可以导入任何一份 Travel Loop，也可以交给 AI Agent 继续优化。
- **可选云备份**：自带 Supabase 表结构，填自己的项目地址与 anon key 即可登录上传 / 拉取。
- **无构建、无依赖**：原生 HTML / CSS / JavaScript，一个静态目录，丢到 GitHub Pages / 任意静态托管就能用。

## 在线使用

- 在线版：<https://fan-1-boop.github.io/travel-loop/>
- 本地版：下载本仓库，直接双击打开 `index.html` 即可（或 `python -m http.server 8080` 后访问 `http://localhost:8080`）。

> 本地打开无需任何配置就能浏览、编辑、打卡、导出。AI 功能需要先在「设置」里填自己的模型 API；云备份为可选项。

## 接入自己的大模型（BYOK）

打开右上角 **设置 → 大模型 API**，选择服务商或填任意兼容 **OpenAI Chat Completions** 协议的地址：

| 服务商 | Base URL | 示例模型 |
|---|---|---|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| 通义千问（阿里云百炼） | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi（月之暗面） | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| 自定义 | 你的兼容地址（含 `/v1` 或完整 `/chat/completions`） | 你的模型名 |

- API Key 只保存在本机浏览器的 `localStorage` 里，由浏览器直接请求你配置的模型服务，不经过任何第三方服务器。
- 如果某个服务不允许浏览器跨域（CORS），请求会失败并给出提示；可换用支持 CORS 的服务，或填一个自己控制的代理地址。
- 首次使用可点「测试连接」验证配置。

### AI 助手工作方式

1. 系统提示词里带上当前行程的完整 `trip.json` 与数据格式说明；
2. 你说需求，模型先用几行话说明改动，再在末尾附完整的新行程 JSON；
3. App 解析该 JSON 并展示修改卡片（天数 / 条目数 / 逐条测算变化），你确认后才应用到行程；也可以忽略或继续提意见；
4. 对话历史中的大段 JSON 会被剥离后再回传给模型，控制 token 消耗；对话记录随行程保存在本地。

> AI 生成内容（票价、车次、开放时间等）可能过时或不准确，请以官方渠道为准；仓库里的 Skill 提供了联网核验的完整工作流。

## 用 Skill 生成高质量攻略（可选）

仓库自带一个通用攻略制作 Skill：[`skill/SKILL.md`](skill/SKILL.md)。把 `skill/` 目录安装到支持 Skills 的 AI Agent 环境中，对它说「帮我做一份 5 天西安的攻略，2 人预算 3000，大学生穷游」，它会：

- 先和你共创关键决策（给 2–3 个方案与代价）；
- 先查城市交通再定住宿、逐条算预算并写依据；
- 联网核验车次、票价、开放时间并标注「已核验 / 需核验」；
- 按 [`skill/references/trip-json.md`](skill/references/trip-json.md) 输出 `trip.json`。

把生成的 `trip.json` 用 App 首页的「导入 trip.json」导入即可。示例文件：[`skill/examples/sample-trip.json`](skill/examples/sample-trip.json)。

## 可选云备份（Supabase）

默认纯本地。需要多设备备份时：

1. 在 [Supabase](https://supabase.com/) 创建免费项目；
2. 打开 SQL Editor，执行 [`supabase/schema.sql`](supabase/schema.sql)（建 `trips` 表并开启 RLS，每人只能读写自己的数据）；
3. 在 Authentication → Providers 中启用 Email，并关闭「Confirm email」（否则注册后拿不到登录态）；
4. 在 App「设置 → 云端备份」填入项目 URL 与 anon public key，注册 / 登录后即可「上传全部本地行程」「从云端拉取」。

说明：当前云同步是**备份 / 迁移级别**（上传整份行程、拉取覆盖本地同 id 行程），不含实时多人协作；Key 与登录态同样只存在本机浏览器。

## trip.json 数据标准

全部行程保存在一个 JSON 对象中（`schema: 1`），详见 [`skill/references/trip-json.md`](skill/references/trip-json.md)。核心结构：

```json
{
  "schema": 1,
  "title": "西安 3 天 2 晚",
  "destination": "西安",
  "people": 2,
  "startDate": "2026-12-26",
  "endDate": "2026-12-28",
  "route": ["西安"],
  "budget": { "total": 3000, "extra": [{ "id": "x1", "t": "机动", "v": 200, "cat": "misc", "why": "临时打车" }] },
  "transit": [{ "city": "西安", "metro": "有 · 多条线路", "logic": "住地铁沿线即可" }],
  "checklist": [{ "id": "c1", "t": "身份证" }],
  "days": [
    { "id": "d1", "title": "Day 1 · 城内", "date": "2026-12-26", "city": "西安",
      "items": [
        { "id": "i1", "time": "09:00-11:00", "type": "spot", "title": "钟楼",
          "budget": 60, "costCat": "ticket", "budgetBasis": "门票 ¥30 × 2", "tags": ["需核验"] }
      ] }
  ],
  "checkins": {}
}
```

预算口径：`Σ条目 budget + Σbudget.extra.v` 为逐条测算合计；实际花费写在 `checkins[itemId].actualCost`（`null` 表示未记，不等于 0）。复盘时已记部分用实际值、未记部分按预算估算。

## 目录结构

```
index.html                  单页入口（直接引用各脚本，无构建）
css/app.css                 样式
js/schema.js                trip.json 规范化、预算/复盘统计、导出 Markdown、AI 提示词、JSON 提取
js/store.js                 本地存储、设置、可选 Supabase 云备份
js/llm.js                   OpenAI 兼容 Chat Completions 客户端（SSE 流式）
js/app.js                   路由、页面渲染、编辑弹窗、打卡记账、AI 对话
js/sample.js                首次打开时载入的示例行程（与 skill/examples/sample-trip.json 同源）
skill/                      攻略生成 Skill（SKILL.md + 格式说明 + 示例）
supabase/schema.sql         可选云备份的建表与 RLS 策略
docs/screenshot-home.png    截图
```

## 数据与隐私

- 没有账号系统、没有统计埋点、没有服务端；行程与对话默认只存在当前浏览器的 `localStorage` 中。
- 模型 API Key、Supabase 配置保存在本机浏览器；它们只会被发往你自己填写的地址。
- 使用 AI 助手时，当前行程 JSON 与最近对话会发给你配置的模型服务商。
- 清除浏览器站点数据会丢失本地行程，重要行程建议用「导出 trip.json」备份。
- `localStorage` 容量有限（一般 5MB 左右），适合存放多份文本型行程；不建议存入大文件。

## 已知限制

- 不包含照片 / 语音附件上传（可先用其他相册工具记录）。
- 云同步为手动上传 / 拉取，非实时协作。
- AI 实时票价与开放时间依赖所接模型的能力，可能过时，请核验。
- 无账号找回机制；本地数据随浏览器存储周期。

## 参与贡献

欢迎提 Issue / PR：新的模型服务商预设、导出样式、数据字段扩展、UI 改进、文档翻译等。请保持「无构建、原生 JS」的定位，避免引入需要打包的框架；改动数据格式时请同步更新 `skill/references/trip-json.md` 并保持向下兼容。

## License

[MIT](LICENSE)
