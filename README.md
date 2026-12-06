# 应急救援记录仪

救援队员离线记录出警任务、人员状态和装备消耗，回站后核对本机留存日志并上传指挥中心。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/views/DispatchView.vue       出动核对台（M27 双站去重/收据/转站）
│   ├── src/components/DispatchDesk.vue  出动身份核对台面板（也内嵌于 mission/debrief 页）
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   │   ├── dispatch-identity.ts  出动复合身份、报警时间/站点证据匹配与去重规划
│   │   └── dispatch-flow.ts      收队定位收据、认领/核查/转站/重认跨模块引擎
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出、出动流转门面
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化（含 dispatch-ledger）
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 任务登记 | `mission` | 任务 | 任务编号、报警时间、事故类型 |
| 出动班组 | `team` | 班组 | 班组编号、值班日期、出勤人员 |
| 伤员登记 | `casualty` | 伤员 | 伤员编号、伤情等级、初步处置 |
| 装备消耗 | `supply` | 装备消耗 | 消耗编号、装备名称、消耗数量 |
| 检伤分类 | `triage` | 检伤 | 检伤编号、分类颜色、处置优先 |
| 区域管控 | `area` | 区域 | 区域编号、管控级别、警戒范围 |
| 生命体征 | `vital` | 体征 | 体征编号、心率读数、血氧浓度 |
| 转运记录 | `transport` | 转运 | 转运编号、伤员编号、目的地院 |
| 危险辨识 | `hazard` | 危险 | 危险编号、危险类型、危险等级 |
| 收队总结 | `debrief` | 总结 | 总结编号、任务编号、经验记录 |
| 通讯记录 | `comm` | 通讯 | 通讯编号、通讯时间、通话对象 |
| 现场气象 | `weather` | 气象 | 记录时间、风向角度、风速读数 |
| 演练记录 | `drill` | 演练 | 演练编号、演练主题、演练日期 |
| 车辆检查 | `gear` | 车辆 | 车辆编号、检查日期、燃油余量 |
| 急救包清单 | `medkit` | 急救包 | 包体编号、物品名称、现有数量 |
| 氧气余量 | `oxygen` | 氧气 | 瓶体编号、当前压力、预估时长 |
| 队员定位 | `position` | 定位 | 定位编号、队员编号、经度坐标 |
| 水源定位 | `hydrant` | 水源 | 水源编号、水源类型、水源压力 |
| 障碍物标记 | `barrier` | 障碍 | 障碍编号、障碍类型、障碍位置 |
| 出警简报 | `report` | 简报 | 简报编号、任务摘要、处置时长 |

## 出动身份去重与收队定位（同编号 M27 双站情景）

任务短编号（如 `M27`）只在单站范围内有意义，两站同一天可能共用同一短编号。
系统以**复合出动身份**作为去重与跨模块挂钩的唯一判据：

```text
任务编号 + 原报警时间 + 站点证据（站点 / 值班簿 / 现场编号）
```

- 手机恢复旧提交、重复保存同一笔出动（相同手机提交号或相同身份事实）只生效一次，
  `createEntry('mission', values, { submitToken })` 命中既有记录时返回
  `{ ok: true, duplicated: true, rowId, message }`，列表不新增。
- A 站 `M27`（报警时间 `08:10`、A 站值班簿）重发只留一条；B 站凭 B 站值班簿、
  不同报警时间（`09:42`）与现场编号独立登记 `M27`，两条记录可按事实分别回查。
- 收队总结跨模块使用**收队定位收据**（`DispatchReceipt`，含收据号、受理号、
  站点、原报警时间、值班簿、现场编号与事件流水）：
  - `claimDispatch` 领取历史处置并开具收据，确认结果回写到任务待办行
    （`收队收据号 / 受理号 / 认领状态` 等字段），同时可生成挂钩收据的收队总结；
  - 迟到的已签值班簿经 `receiveDutyLogEvidence` 与每张收据同时核对报警时间和站点证据：
    不同报警时间判为独立出动；同号同报警时间但站点证据不相容（或原收据未钉站点）
    则转入「归属待核」；
  - `inspectDispatchClaim` 给出原认领能否续办的核查结论；通过后
    `continueOriginalClaim` / `completeOriginalClaim` 办完原认领；
  - `transferDispatchClaim` 把已受理处置转给另一站再核（受理号沿用，原收据留痕转出，
    生成接收站新收据），`reclaimDispatch` 由接收站凭本站值班簿重认；
  - `queryDebriefSources({ station, alarmTime, dutyLog })` 按来源事实查各站总结，
    保证站 B 历史不会被误归到站 A；总结执行「总结确认」时经
    `runAction('debrief', id, '总结确认')` 自动把确认结果回写任务待办。
- 领域规则在 `frontend/src/domain/dispatch-identity.ts`（归一/匹配/分类/规划）与
  `frontend/src/domain/dispatch-flow.ts`（收据、认领、核查、转站、重认引擎），
  台账持久化在 `frontend/src/data/dispatch-ledger.ts`（localStorage 键
  `rescue-logger:dispatch-ledger`），统一门面仍在 `frontend/src/api/local-service.ts`
  （另导出 `登记出动`、`领取处置开具收据`、`转给另一站再核`、`按来源查总结` 等中文别名）。
- 界面入口：侧边栏「出动核对台」（路由 `/dispatch`，组件
  `frontend/src/components/DispatchDesk.vue`），并内嵌在「任务登记」「收队总结」
  工作台页面底部；台内有「载入 M27 双站情景」按钮可一键复现题述全链路。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `rescue-logger:entries` 这一项，或调用 `resetModule(模块)`。
