# 架构说明

本仓库是 Chinese-8-Ball 的 monorepo。目标有两件事：

1. 用 HTML 页面做 3D 中式八球瞄准练习。
2. 分析同一次练球、多台设备同时拍摄的视频，辅助拆解技术细节。

当前阶段已经完成训练页、冻结几何复用和本机训练记录入库。视频分析仍是后续能力。

## 分层

```text
apps/web            浏览器入口：3D 瞄准训练 + 开发用袋口几何核对
apps/api            本地 HTTP 边界：训练记录校验、入库与回读
packages/schemas    跨语言契约，含训练场次与逐题记录
packages/geometry   浏览器侧球台几何与瞄准计算
services/vision     多机位视觉流水线
data/               本地视频与中间结果，不入库
```

## 为什么这样拆

- 瞄准练习必须在浏览器本地完成，不能依赖 Python 服务才能转动视角、计算假想球。
- 训练真值只来自 `packages/geometry`。页面和 API 都不另写一套瞄准公式。
- 训练记录需要按场次回读，因此走本机 FastAPI 和 PostgreSQL。API 只校验格式、题数和汇总一致性。
- 多机位视频分析计算量大，放在 `services/vision`，由 `apps/api` 编排。
- Web、API、Vision 通过 `packages/schemas` 共享契约，避免各写一套字段。训练记录使用独立的 `TrainingSession` / `TrainingTrial`，不复用视频用的 `Session` / `Clip`。

## 运行关系

```mermaid
flowchart LR
  browser[apps/web] --> geometry[packages/geometry]
  browser --> api[apps/api]
  api --> postgres[(PostgreSQL)]
  api --> schemas[packages/schemas]
  browser --> schemas
  api --> vision[services/vision]
  vision --> schemas
  vision --> dataDir[data]
```

当前运行方式：

- 默认打开 http://127.0.0.1:5173/ 进入训练页。`?dev=1` 才进入袋口几何核对。
- `apps/web` 通过 Vite 把 `/api` 代理到 `127.0.0.1:8000`。
- `apps/api` 在启动时迁移 `training_session` 与 `training_trial`，并提供整场写入、UUID 回读和练习逐题追加。
- PostgreSQL 只绑定 `127.0.0.1:5432`。正式库用 `DATABASE_URL`，API 测试用独立的 `TEST_DATABASE_URL`。
- `services/vision` 仍只暴露流水线阶段列表。

## 后续落点

| 能力 | 落点 |
| --- | --- |
| 3D 球桌、假想球、入位与盲测 | `apps/web` + `packages/geometry` |
| 训练记录校验、幂等入库、回读 | `apps/api` + PostgreSQL |
| 多文件上传、任务状态 | `apps/api` |
| 时间同步、标定、检测、重建 | `services/vision` |
| 原始视频与中间结果 | `data/raw`、`data/processed` |

## 数据约定

- 视频文件不进入 Git。
- 一次视频分析对应一个 `Session`，其中包含多路 `Clip`。
- 一次训练对应一个本机场次 UUID。盲测一场 10 题；练习场次可在确认后逐题追加。练习成绩不计入盲测达标率。
- 世界坐标以球台为基准，球台尺寸作为标定参照。
- 袋口瞄准点、净宽、碰撞轮廓和幽灵球公式保持冻结。
