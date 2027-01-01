# Chinese-8-Ball

帮助练习中式八球：用 3D 页面做瞄准训练，并分析同一次练球中多台设备同时拍摄的视频。

当前训练页已提供乔氏 Q8 球台的三维站立观察，外观按商品台呢、漆木库边和皮袋来做。盲测标记、题库和本地记录仍在后续阶段。视频分析尚未实现。

## 目录

```text
apps/web            Vite + TypeScript 页面入口
apps/api            FastAPI 本地服务
packages/schemas    Session / Clip / Camera / SyncMarker / Shot 契约
packages/geometry   球台尺寸与坐标系占位
services/vision     多机位视觉流水线占位
docs/               架构与领域说明
data/raw            本地原始视频，不入库
data/processed      本地中间结果，不入库
```

更细的分层见 [docs/architecture.md](docs/architecture.md)，多机位模型见 [docs/domain.md](docs/domain.md)。

## 环境

- Node.js 20+
- pnpm 9+
- Python 3.12+
- uv

## 安装

```bash
pnpm install
uv sync
```

## 启动

```bash
pnpm dev:web
pnpm dev:api
```

- Web: http://127.0.0.1:5173
- 训练页默认进入自然观察。左侧可调眼高、台高、台宽、FOV 和站距。瞄准线观察与俯视核对需先点“揭晓核对视角”。
- API 健康检查: http://127.0.0.1:8000/health

## 检查

```bash
pnpm lint
```

确认视觉包可导入：

```bash
uv run --package chinese-8-ball-vision python -c "from chinese_8_ball_vision import describe_pipeline; print(describe_pipeline())"
```

## 数据约定

练习视频和分析中间结果只放在本地 `data/`，不要提交到 Git。
