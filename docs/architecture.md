# 架构说明

本仓库是 Chinese-8-Ball 的 monorepo。目标有两件事：

1. 用 HTML 页面做 3D 中式八球瞄准练习。
2. 分析同一次练球、多台设备同时拍摄的视频，辅助拆解技术细节。

当前阶段只建立边界，不实现瞄准算法或视觉算法。

## 分层

```text
apps/web            浏览器入口：3D 瞄准练习 + 多机位复盘
apps/api            本地 HTTP 边界：Session、上传、任务状态
packages/schemas    跨语言契约
packages/geometry   浏览器侧球台几何与瞄准计算
services/vision     多机位视觉流水线
data/               本地视频与中间结果，不入库
```

## 为什么这样拆

- 瞄准练习必须在浏览器本地完成，不能依赖 Python 服务才能转动视角、计算瞄准线。
- 多机位视频分析计算量大，放在 `services/vision`，由 `apps/api` 编排。
- Web、API、Vision 通过 `packages/schemas` 共享 Session / Clip 模型，避免各写一套字段。
- `packages/geometry` 先服务浏览器。视觉重建所需几何暂时留在 `services/vision`，等两边模型稳定后再考虑共享内核。

## 运行关系

```mermaid
flowchart LR
  browser[apps/web] --> api[apps/api]
  browser --> geometry[packages/geometry]
  api --> vision[services/vision]
  api --> schemas[packages/schemas]
  vision --> schemas
  browser --> schemas
  vision --> dataDir[data]
```

骨架阶段：

- `apps/web` 只提供可启动的占位页。
- `apps/api` 只提供 `GET /health`。
- `services/vision` 只暴露流水线阶段列表。

## 后续落点

| 能力 | 落点 |
| --- | --- |
| 3D 球桌、瞄准线、幽灵球 | `apps/web` + `packages/geometry` |
| 多文件上传、任务状态 | `apps/api` |
| 时间同步、标定、检测、重建 | `services/vision` |
| 原始视频与中间结果 | `data/raw`、`data/processed` |

## 数据约定

- 视频文件不进入 Git。
- 一次分析对应一个 `Session`，其中包含多路 `Clip`。
- 世界坐标以球台为基准，球台尺寸作为标定参照。
