# 自然观测瞄准训练系统第三轮评审

2026-12-31 · OpenAI · `feat/3d-aim-trainer`

| 评审对象 | 结论 |
| --- | --- |
| [设计冻结稿 · 0b04e99](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md) | 通过，保留第一版冻结范围 |
| [实施计划 · 8cf028e](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/8cf028e31a65059402fca53c37f0c6c20bfebf79/docs/natural-observation-aim-trainer-implementation.md) | 有条件通过，建议在确认计划前补齐下列四项 P0 约定 |

本轮核对了两次提交、现有工程骨架和误差计算的边界。下文列出的是建议加入实施计划的验收条件。训练页尚未实现，本轮没有运行应用或工程测试。

## 1. 上轮意见核对

| 上轮意见 | 冻结稿中的处理 | 结果 |
| --- | --- | --- |
| 单独测量鼠标操作误差 | [§5.1](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L139-L153) 分别记录像素和毫米误差，保留独立基线 | 通过 |
| 减少实验 A 的答案记忆 | [§11](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L441-L459) 多组交叉随机，清除提示，整组揭晓 | 通过 |
| 区分距离与方向判断 | [§7](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L313-L319)、[§10](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L372-L410) 用进球线定义方向，保留球心位置、径向、切向三项核心指标 | 通过 |
| 区分自由与固定观察 | [§4.1](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L97-L109) 按训练或测试目的约束站位 | 通过 |
| 校验球型可行性 | [§8.1](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L333-L343) 检查可达区域、首次接触和进袋路径 | 通过 |

## 2. P0 · 确认实施计划前应写清的四项约定

### P0-1　距离和方向的判断边界

对应[设计稿 §10](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L372-L427) 和[实施阶段 A](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/8cf028e31a65059402fca53c37f0c6c20bfebf79/docs/natural-observation-aim-trainer-implementation.md#L65-L87)。

径向误差 $e_r$ 和切向误差 $e_t$ 的定义成立。两者同时接近零时，仍需检查球心位置误差。设球径为 57.15 mm，目标球球心在原点，进球方向沿 $+X$，正确假想球球心为 $(-57.15,0)$。若点到 $(57.15,0)$，则 $e_r=e_t=0$，球心位置误差却达到 114.30 mm，方向反了 180°。

切向误差还受估计距离影响。下表中两次判断的方向完全相同。

| 估计点到目标球心的距离 | 方向偏差 | 切向误差 |
| --- | ---: | ---: |
| 1.00 个球径 | +10° | +9.92 mm |
| 0.85 个球径 | +10° | +8.44 mm |

建议保留三项核心指标，另在几何模块中计算方向角，辅助解释距离变化时的切向误差。沿用设计稿中的 $u$ 和 $t$，令 $v=\hat G-O$。

$$
e_\theta=\operatorname{atan2}\bigl(v\cdot t,\ v\cdot(-u)\bigr)
$$

正方向与 $e_t$ 一致。该角以目标球球心为顶点，与以母球为顶点的瞄准方向误差分别记录。估计点和目标球球心重合时，方向角记为未定义，保留其他有效指标。

**验收**　加入上面两组数值用例，以及估计点等于真值、等于目标球球心的用例。反向点不能判为正确，未定义的角度不能按 0° 参与汇总。

### P0-2　默认配置必须能唯一确定几何与视角

对应[设计稿 §6](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L189-L280) 和[实施阶段 A、B](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/8cf028e31a65059402fca53c37f0c6c20bfebf79/docs/natural-observation-aim-trainer-implementation.md#L65-L109)。

`cloth_from_floor` 与 `cushion_nose` 同时为空时，现有近似式无法算出台呢高度。`measured: false` 只能描述数据来源。袋口内收距离、显示器尺寸和 FOV 也存在空值。

- 阶段 A 写清台呢高度的回退值或推导方法，统一地面与台面高度基准。明确角袋和中袋的开口端点、中心坐标，以及内收参数缺失时的取值。
- 阶段 B 明确 FOV 的水平或垂直定义。没有显示器尺寸时，使用有记录的默认视场角，界面标示尚未校准。
- 写清每类参数的单位、范围、覆盖顺序和非法输入处理。几何计算和渲染共用同一份解析后的配置。

**验收**　使用未实测、未校准的默认配置可以生成六个袋口、有效球心高度和可用视角。修改台面宽度后，袋口坐标和渲染同步更新。单独改变眼高或 FOV 时，同一球型的几何真值保持不变。

### P0-3　实验 C 的镜像配对和符号

对应[设计稿 §11](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L470-L472) 和[实施阶段 E](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/8cf028e31a65059402fca53c37f0c6c20bfebf79/docs/natural-observation-aim-trainer-implementation.md#L146-L162)。

设计稿规定 $t$ 由进球方向逆时针旋转 90° 得到。假设球型、观察位置和估计点一起镜像，镜像后的径向误差保持不变，切向误差反号。

$$
e_r'=e_r,\qquad e_t'=-e_t
$$

保留原始有符号误差、镜像归一化后的配对误差和绝对误差。比较同一球型左右侧的相对偏差时，先将镜像侧换回原题坐标。分析固定方向的偏差时，另看未归一化的分组结果。

**验收**　阶段 A 验证镜像前后的符号关系。阶段 E 用一对完全镜像的 +3 mm 和 −3 mm 切向误差验证，归一化后配对差为 0 mm，两侧绝对误差均为 3 mm。不能由原始均值为零推出判断准确。

### P0-4　单题提交与答案揭晓分开处理

对应[设计稿 §9.3](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L367-L370) 和[实施阶段 C](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/8cf028e31a65059402fca53c37f0c6c20bfebf79/docs/natural-observation-aim-trainer-implementation.md#L111-L127)、[阶段 E](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/8cf028e31a65059402fca53c37f0c6c20bfebf79/docs/natural-observation-aim-trainer-implementation.md#L146-L162)。

阶段 C 的“提交后显示真值”仅适用于即时反馈。建议从阶段 C 开始就让反馈策略决定何时揭晓。

| 状态 | 可见真值和误差 | 可用瞄准线观察与俯视核对 |
| --- | --- | --- |
| 作答中 | 否 | 否 |
| 单题已提交，整组未完成 | 否 | 否 |
| 即时反馈已揭晓 | 是 | 是 |
| 整组已完成并揭晓 | 是 | 是 |

**验收**　用两道题完成一次整组盲测。第一题提交后，任何入口均不得显示误差、正确线路、假想球或暗示答案的反馈。第二题作答时清除上一题痕迹。全组完成后才能回看两题。控制实验、标准化测试和迁移测试按题目锁定站位、眼高及 FOV，日常自然观察继续允许移动。

## 3. P1 · 纳入对应阶段的验收清单

### B、C　投影精度与实际观察体验

- 用已知球心高度平面上的点完成“世界坐标 → 屏幕坐标 → 同一平面上的世界坐标”往返测试。覆盖远近台、台边、不同视场角、视口比例和设备像素比。
- 分开报告浮点投影误差与屏幕像素取整后的毫米误差，记录各自的容差。用同条件的点击基线解释正式成绩，保留原始成绩。
- 建议阶段 B 单独做一次实际体验验收，观察球台远近比例、不同距离的球体大小，以及左右移动后球体遮挡和厚薄关系的变化。记录体验时的显示区域、观看距离和视角配置，供后续复现。

### E、F　本地记录与校准

阶段 E 已要求基线独立保存，阶段 F 才安排持久化。建议在阶段 E 前确定最小记录结构和存储接口，阶段 E 验证基线的独立存取，阶段 F 完成汇总、导入导出与校准恢复。

建议使用 IndexedDB 保存场次与基线，保留 JSON 导入导出。YAML 提供初始默认值，用户校准值保存在浏览器本地。`data/records/` 可作为显式导出后的建议归档位置。刷新后应能恢复场次、基线关联和校准设置。

在[设计稿 §12](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/0b04e991b71b599222f692add98540b8559446e7/docs/natural-observation-aim-trainer.md#L474-L494) 已有字段之外，建议补充以下复现信息。

| 用途 | 字段 |
| --- | --- |
| 解释历史数据 | `schema_version`、`geometry_version` |
| 追溯题目与场次 | `session_id`、`trial_id`、`layout_id` |
| 复现实验及配对 | `experiment_id`、`pair_id`、`random_seed`、实际题序 |
| 解释像素尺度 | `viewport_size`、`device_pixel_ratio` |

### A、D、G　边界测试与构建

- 阶段 A 覆盖首次接触点、未碰撞、擦边相切、退化向量及库边可达性。未碰撞单独统计，不产生虚假的目标球方向和袋口误差。
- 阶段 D 区分合法贴库球和无法直接击打的球型。若第一版正式题库暂时排除所有贴库题，应明确这是选题范围，保留几何合法性的独立判断。
- 阶段 G 在完整浏览器训练流程之外，验证静态配置随生产构建正确加载。建议执行以下命令，几何测试脚本由阶段 A 补齐。

```bash
pnpm lint
pnpm --filter @chinese-8-ball/geometry test
pnpm --filter @chinese-8-ball/web build
```

## 4. 结论

保留 A 至 G 的实施顺序和逐阶段验收方式。建议将四项 P0 约定写入实施计划，再开始阶段 A。P1 分别随对应阶段验收。第一版继续聚焦自然站立时的假想球球心判断，无需引入外部摄像设备、视频分析或出杆物理模拟。
