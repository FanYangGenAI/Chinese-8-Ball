# Chinese-8-Ball

帮助练习中式八球：用 3D 页面做瞄准训练，并分析同一次练球中多台设备同时拍摄的视频。

当前训练页默认进入乔氏 Q8 整桌的自由观察。可以蹲下、绕台观察、回到击球线附近后放置假想球，也可以自由摆球或按近中远台抽题，完成练习揭晓和十次盲测。盲测与练习记录写入本机 PostgreSQL。视频分析尚未实现。袋口几何核对只保留在开发入口。

## 目录

```text
apps/web            Vite + TypeScript 训练页与几何核对页
apps/api            FastAPI 本地训练记录服务
packages/schemas    Session / Clip / Camera / SyncMarker / Shot 与训练记录契约
packages/geometry   球台尺寸、袋口几何与瞄准计算
services/vision     多机位视觉流水线占位
docs/               架构、领域与训练方案
data/raw            本地原始视频，不入库
data/processed      本地中间结果，不入库
```

更细的分层见 [docs/architecture.md](docs/architecture.md)，多机位模型见 [docs/domain.md](docs/domain.md)。训练规格见 [docs/training-mode-implementation.md](docs/training-mode-implementation.md)。

## 环境

- Node.js 20+
- pnpm 9+
- Python 3.12+
- uv
- Docker（本机 PostgreSQL）

## 安装

```bash
pnpm install
uv sync
copy .env.example .env
# macOS / Linux: cp .env.example .env
```

把 `.env` 里的密码改成本机值。仓库不提交 `.env`。API 测试使用独立库 `chinese8_test`，连接串写在 `TEST_DATABASE_URL`，不要指向正式训练库。

## 启动

先启动只绑定 `127.0.0.1:5432` 的数据库：

```bash
docker compose up -d
```

已有数据卷不会自动创建测试库。若还没有 `chinese8_test`，先建库：

```bash
docker exec chinese-8-ball-postgres psql -U chinese8 -d chinese8 -c "CREATE DATABASE chinese8_test;"
```

再分别启动 API 和页面：

```bash
pnpm dev:api
pnpm dev:web
```

- 训练页: http://127.0.0.1:5173/
- 袋口几何核对: http://127.0.0.1:5173/?dev=1
- API 经 Vite 代理: http://127.0.0.1:5173/api/health
- API 直连健康检查: http://127.0.0.1:8000/api/health

训练页左侧可调眼高（蹲下 `980 mm` 到站立上限）、站距和视线俯仰。布置阶段侧栏会尽量一次显示完；开始作答后侧栏收起，台面上保留确认、揭晓误差和“菜单”按钮。绕台观察后回到击球线附近即可放置估计点；“回到入位”只作辅助吸附。放置标记可在假想球和进球点之间选择，练习和盲测共用。径向专项只判断一个球径的远近，角度专项只判断进球线反向。点进这两种专项，或点“下一题”，都会随机抽取新的球位、袋口和切角。盲测满 10 题前不显示答案；完成后显示 `5 / 10 / 15 mm` 达标率，主阈值 `10 mm`。专项成绩不计入盲测达标率。

## 检查

```bash
pnpm --filter @chinese-8-ball/geometry test
pnpm --filter @chinese-8-ball/web test
pnpm --filter @chinese-8-ball/geometry lint
pnpm --filter @chinese-8-ball/web lint
uv run --package chinese-8-ball-api pytest apps/api/tests
pnpm lint
```

确认视觉包可导入：

```bash
uv run --package chinese-8-ball-vision python -c "from chinese_8_ball_vision import describe_pipeline; print(describe_pipeline())"
```

## 数据约定

- 练习视频和分析中间结果只放在本地 `data/`，不要提交到 Git。
- 训练记录保存在本机 PostgreSQL，不随仓库分发。
- API 测试写入 `chinese8_test`，正式训练记录留在 `chinese8`。
- API 只校验并入库，不重算瞄准几何。
