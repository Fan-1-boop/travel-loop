# trip.json 数据格式（schema: 1）

Travel Loop 的全部行程数据都是单个 JSON 对象，可保存为 `trip.json` 在 App 中导入/导出。缺少的字段会被自动补默认值；`id` 缺失时会自动生成。

## 顶层字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `schema` | number | 固定 `1` |
| `id` | string | 行程唯一 id（导入冲突时 App 会自动分配新 id） |
| `title` | string | 行程标题 |
| `destination` | string | 目的地（展示用，可用 `/` 分隔多城） |
| `people` | number | 人数，默认 2；预算默认按这个人数合计 |
| `startDate` / `endDate` | string | `YYYY-MM-DD`，可留空 |
| `summary` | string | 一句话概述（天数 · 人数 · 预算） |
| `route` | string[] | 路线城市顺序，如 `["西安","华山","西安"]` |
| `tips` | `{t, v}[]` | 提示与核验卡：天气、装备、预约须知、核验结果等；`v` 支持 `\n` 换行与 `<b>`、`<br>` |
| `budget` | object | 见下 |
| `bookings` | object[] | 要买要订项：`{id, kind, title, note, links:[{t,u}]}` |
| `transit` | object[] | 城市交通能力：`{city, metro, metroFare, bus, bike, taxi, student, logic, src}` |
| `transitNote` | string | 城市交通的总体结论 |
| `checklist` | `{id, t}[]` | 出发清单 |
| `days` | object[] | 每日行程，见下 |
| `checkins` | object | 打卡与记账状态，键为条目 id；App 自动维护，AI 不要改动 |
| `chat` | object[] | AI 对话记录；App 自动维护 |
| `createdAt` / `updatedAt` | string | ISO 时间，App 自动维护 |

### `budget`

```json
{
  "total": 4000,
  "currency": "CNY",
  "cats": {
    "rail": "城际交通", "local": "市内交通", "ticket": "门票 / 索道",
    "food": "餐饮", "stay": "住宿", "misc": "机动 / 其他"
  },
  "extra": [
    { "id": "x1", "t": "机动", "v": 300, "cat": "misc", "why": "伴手礼 / 临时打车" }
  ],
  "note": "超支时可从哪些项压缩、取舍说明"
}
```

- `total`：预算上限（全行程、`people` 人合计）。
- `extra`：无法挂到具体条目的预留项，`v` 计入逐条测算合计。
- 分类 key 可以复用 `cats` 中的，也可以新增并同时在 `cats` 里起中文名。

### `days[]`

```json
{
  "id": "d1",
  "title": "Day 1 · 西安城内",
  "date": "2026-12-26",
  "city": "西安",
  "items": [ /* Item[] */ ]
}
```

### `items[]`

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 条目唯一 id；修改时保留原 id，打卡记录才能对上 |
| `time` | string | 如 `09:00-11:00`、`上午`，可留空 |
| `type` | string | `spot` 景点 / `food` 餐饮 / `transit` 交通 / `hotel` 住宿 / `note` 提示 |
| `title` | string | 条目标题 |
| `desc` | string | 玩法、交通方式、注意事项；支持 `<b>` 与换行 |
| `nav` | string | 高德地图搜索关键词（App 会生成「地图」跳转链接） |
| `city` | string | 所在城市（用于地图搜索范围） |
| `tags` | string[] | 如 `["已核验","12306实时"]`、`["需核验"]` |
| `tips` | string[] | 附加提示，逐条展示 |
| `picks` | object[] | 备选/餐厅：`{name, addr, cost, why}` |
| `links` | object[] | 外部链接：`{t, u}`，如官方购票入口、预约页 |
| `budget` | number | 该条目预算（`people` 人合计，元）；没有花费或不涉及预算时省略 |
| `costCat` | string | 预算分类 key，对应 `budget.cats` |
| `budgetBasis` | string | 预算依据，如 `门票 ¥50 × 2`、`¥380 × 2 晚` |

## 打卡与记账（App 写入，AI 请保留）

`checkins[itemId] = { checked, note, actualCost, hasIssue, updatedAt }`

- `actualCost`：该项实际花费（`people` 人合计），`null` 表示未记，不等于 0。
- 出发清单的勾选也存在 `checkins["chk:" + checklistId]`。
- 复盘统计口径：已记部分用实际值替换预算；未记部分按预算估算。

## 最小可用示例

```json
{
  "schema": 1,
  "title": "西安 3 天 2 晚",
  "destination": "西安",
  "people": 2,
  "startDate": "2026-12-26",
  "endDate": "2026-12-28",
  "budget": { "total": 3000, "extra": [{ "id": "x1", "t": "机动", "v": 200, "cat": "misc", "why": "临时打车" }] },
  "days": [
    {
      "id": "d1", "title": "Day 1 · 城内", "date": "2026-12-26", "city": "西安",
      "items": [
        { "id": "i1", "time": "09:00-11:00", "type": "spot", "title": "钟楼", "nav": "西安钟楼", "city": "西安",
          "desc": "地标打卡，登楼需门票。", "budget": 60, "costCat": "ticket", "budgetBasis": "门票 ¥30 × 2", "tags": ["需核验"] }
      ]
    }
  ]
}
```

完整示例见 `../examples/sample-trip.json`（武汉 → 南昌 → 景德镇 → 黄山·祁门 6 天 5 晚，含 36 个条目、逐条预算与打卡数据格式）。
