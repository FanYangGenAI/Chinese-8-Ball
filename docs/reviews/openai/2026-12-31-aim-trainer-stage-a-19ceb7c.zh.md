# 自然观测瞄准训练 · 阶段 A 实现评审

2026-12-31 · OpenAI · `feat/3d-aim-trainer` · [19ceb7c](https://github.com/FanYangGenAI/Chinese-8-Ball/commit/19ceb7c92314b670230a8afb649deed698e57d4f)

**阶段 A 暂不通过，建议修正后复验，再进入阶段 B。** [上轮锁定的 A1、A2](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/docs/reviews/openai/2026-12-31-aim-trainer-053bb77-follow-up.zh.md#L18-L51) 均通过。当前影响验收的三项问题涉及袋角阻挡、无有效碰撞的球型和袋口横向偏差。它们都能在现有理想几何模型内复现，无需增加物理引擎或三维页面。

评审依据为[阶段 A 工作与验收项](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/docs/natural-observation-aim-trainer-implementation.md#L102-L134)、[球型合法性](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/docs/natural-observation-aim-trainer.md#L341-L351)和[误差定义](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/docs/natural-observation-aim-trainer.md#L442-L458)。以下坐标均以台面中心为原点，单位为 mm。除特别说明，使用默认台与上中袋，母球心记作 Q，目标球心记作 O，袋口瞄准点 P = (0, 630)，球径 D = 57.15，半径 R = 28.575。

## 1. 影响验收的三项问题

### A-01　大角度中袋路线穿过袋角，仍被判合法

[legality.ts 第 113–147 行](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/legality.ts#L113-L147) 在轨迹到库边线段的最短距离小于球半径时，又根据最近的库边点是否靠近袋口跳过检查。[库边线段](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/legality.ts#L149-L166) 已经留出了袋口空隙。再次豁免袋口附近的实体线段端点，会漏掉撞袋角的情况。

**最小复现**　Q = (1000, 370)，O = (500, 500)，指定 `top-side`。母球、目标球和袋口中心共线。调用 `pathClearanceMm(O, P)` 得到 10.694，远小于 R，`checkLayoutLegality` 却返回 `legal: true` 且问题列表为空。左右镜像得到相同结果。

为判断影响范围，令 α 为进袋方向与上中袋法线之间的有符号夹角，u = (sin α, cos α)，O = P − 400u，Q = P − 700u。按 1° 步长从 −85° 扫到 +85°。这 171 道都是直线击球，变化的是入袋方向。按照当前两条直库边和 85 mm 开口，中心轨迹到最近袋角的最短距离为 42.5 cos α。

| 入袋方向 | 样本数 | 按现有几何及 0.05 mm 容差应通过 | 实际通过 |
| --- | ---: | ---: | ---: |
| 绝对值 0°–47° | 95 | 95 | 95 |
| 绝对值 48°–85° | 76 | 0 | 76 |

这组结果只验证仓库采用的简化几何。不能据此推断真实球台的进球率或极限角度。

**修复与回归**　按球心轨迹到实际库边线段及端点的最小距离判定，保留袋口空隙，取消对实体袋角的整体豁免。非零内收时也要检查瞄准点到真实开口之间的剩余路线。加入上述反例及镜像，预期包含 `object-path-blocked`。保留 0°、47° 合法对照，48°、60° 应拒绝。

### A-02　恰好相切和超过 90° 的切球被接受

[legality.ts 第 84–99 行](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/legality.ts#L84-L99) 接受 `graze`，并用 0.5 mm 的位置容差判断是否在预期位置首次接触。近切线时，射线的两个交点可能都落在容差内，导致把离开目标球的交点当成首次接触点。

固定 O = (0, 0)，正确假想球球心 G = (0, −57.15)。下列三题当前都返回合法。

| Q | 切角 | 实际检查结果 | 预期 |
| --- | ---: | --- | --- |
| (−300, −57.75) | 89.8854° | 首次接触在 G | 保留为正例 |
| (−300, −57.15) | 90° | `graze`，法向速度分量为 0 | 拒绝 |
| (−300, −56.55) | 90.1146° | 首次接触点距 G 约 0.2286，G 是第二交点 | 拒绝 |

对 90° 的例子，若估计点正好取 G，[errors.ts 第 184–209 行](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/errors.ts#L184-L209) 还会给出目标球方向误差 0° 和袋口偏差 0 mm。理想相切时没有法向动量传递，无法由此推出目标球运动路线。

**修复与回归**　合法直击应要求瞄准方向与进球方向的点积为正，并验证首次接触为有效命中。保留几何接触的 `graze` 分类，但对零法向传递不生成目标球路线和袋口偏差。用上表三题区分有效薄球、切线和第二交点。不要用较大的经验切角上限误删有效薄球。

### A-03　袋口横向偏差在偏离更大时可能反而归零

[errors.ts 第 237–247 行](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/errors.ts#L237-L247) 将 P 投影到目标球运动的无限直线上，再取残差的横向分量。这个值不能表达球到达袋口横截面时的横向偏差。

固定 O = (0, 0)。上中袋横截面为 y = 630，以下数值按理想初始方向直线外推，仅比较几何偏差的绝对值。

| Q | 估计假想球球心 | 目标球偏角绝对值 | 当前结果 | 横截面预期 |
| --- | --- | ---: | ---: | ---: |
| (0, −300) | (28.575, −49.493352) | 30° | 272.798 | 363.731 |
| (0, −300) | (49.493352, −28.575) | 60° | 272.798 | 1091.192 |
| (250, −250) | (57.15, 0) | 90° | 约 0 | 无正向交点，应为空 |

**修复与回归**　建议在接口中明确参考截面和左右符号。若沿用过 P 且垂直于理想进球方向 u 的截面，设实际目标球单位方向为 v，L 为 O 到 P 的距离。当 v·u 大于数值容差时，交点为 O + v × L / (v·u)，再取交点相对 P 的有符号横向分量。平行、反向、无有效碰撞时返回空值。加入左右镜像、正中、30°、60°、90° 和反向用例，确保缺失值不计作零误差。

## 2. 同次修订建议一并处理

### A-04　贴库判断把中袋开口当成实体库边

[isFrozenToRail](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/legality.ts#L45-L55) 只比较矩形边界。[现有测试](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/tests/legality.test.ts#L34-L45) 把 O = (0, 601.425) 放在上中袋正前方，断言贴库。该点距最近的实际库边端点约 51.213，大于球半径 28.575。改为 O = (200, 601.425) 时，距实体库边恰为 28.575。

建议按实际库边线段和端点测距。前者应为非贴库，后者应为贴库。保留一例真正贴库且路径可达的球型，明确断言 `legal`，分开验证球型合法性与题库筛选。

### A-05　配置回退后数值、单位与来源标记可能不一致

| 输入 | 当前结果 | 建议 |
| --- | --- | --- |
| [球台](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/table.ts#L146-L172)声明 `units: cm`，`side_aim_inset: 2` | 输出单位 mm，内收直接保留为 2 | 对不支持的单位拒绝该组尺寸或回退到有效的毫米配置。测试数值落在允许范围内的错误单位。 |
| [显示器](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/config.ts#L174-L195)缺少 FOV，轴为 horizontal | 50° 水平 | 回退时同时重置数值和轴为 50° 垂直，保持未校准。 |
| 显示器配置含对角线 −1、观看距离 0、FOV 50、已校准 | 对角线保留 −1，观看距离回退为 600，仍显示已校准 | 校验尺寸和观看距离，失效的校准应清除标记。 |
| [球员](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/config.ts#L147-L171)眼高 0，来源与状态均标为实测 | 回退到 1582，仍标为实测 | 返回值和来源标记同步回退。 |

### 测试解释

- [假想球独立性测试](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/tests/ghost-ball.test.ts#L21-L28) 当前以相同参数调用同一函数两次。建议固定目标球和袋口，改变母球位置，通过完整误差计算验证核心指标不变、瞄准方向随题型变化。
- [判对阈值](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/19ceb7c92314b670230a8afb649deed698e57d4f/packages/geometry/src/errors.ts#L52-L80) 硬编码了 0.05 mm 和 0.05°。若仅用于几何精度检查，建议注明用途。若用于训练评分，须单独确认评分规则，避免把数值容差直接当作人的视觉判断标准。

## 3. 验证记录

- 核对了 `19ceb7c` 及其直接父提交 `dbd15ef`。变更限于配置、几何包及锁文件。本轮没有修改训练实现。
- 在隔离目录核对 43 个配置、源码、测试及构建相关文件与提交中的 Git 对象一致。使用锁定依赖运行 `pnpm --filter @chinese-8-ball/geometry test`，5 个文件、26 项全部通过。另在 HEAD 相同且工作区干净的本地仓库运行 `pnpm lint`，通过。
- A1 的六袋坐标、镜像、内收和参考假想球位置符合约定。A2 经配置覆盖入口复核，四组台呢高度依次为 814、794、795、792 mm。顶高 830 且缺测时球心离地为 822.575 mm。
- 额外用六个袋口、三个目标球位置和 −80° 至 +80° 的 33 个入射角组合，核对 594 个理想首次接触。母球接触时球心与假想球球心的最大距离小于 10⁻⁹ mm。这项检查只针对球间几何，不包含库边遮挡。上述额外算例独立于原有 26 项测试。

**复验建议**　先修正 A-01 至 A-03 并加入相应正反例，同次核对 A-04 和 A-05。复验时保留 A1、A2 和原有测试的有效覆盖，修正中袋贴库用例的错误预期，再运行几何测试与 lint。
