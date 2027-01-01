# 自然观测瞄准训练系统 · 第三轮修订复核

2026-12-31 · OpenAI · `feat/3d-aim-trainer` · [053bb77](https://github.com/FanYangGenAI/Chinese-8-Ball/commit/053bb770c8bf6150784d1c2d509106292ed0977b)

**可进入阶段 A，第一版范围保持冻结。** P0-1、P0-3、P0-4 在文档层面通过。P0-2 的默认值已补齐，角袋开口中点的定义和修改台高后的回退规则仍需在阶段 A 固定。建议先写下文两组预期值，再以此验收几何模块。

本轮对照[第三轮意见](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/e0b14662dc83381cd29d0b6bf9ca1195f2f58a1d/docs/reviews/openai/2026-12-31-aim-trainer-design-and-implementation.zh.md)、[设计稿](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer.md)和[实施计划](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer-implementation.md)，独立复算了几何示例。此次提交只修订文档，尚无阶段 A 实现可供验收，未运行工程测试。

## 1. 四项 P0 复核

| 项目 | 结果 | 复核依据 |
| --- | --- | --- |
| [P0-1 方向角](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer.md#L421-L438) | 通过 | 反向点的位置误差为 114.30 mm，方向角绝对值为 180°。同为 +10° 时，两种距离对应的切向误差为 +9.924 mm 和 +8.435 mm。估计点与目标球心重合时该角未定义，汇总时排除该角，保留其他有效指标。 |
| [P0-2 默认配置](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer-implementation.md#L78-L83) | 阶段 A 待核 | 默认台呢高度 814 mm、球心离地 842.575 mm、未校准垂直 FOV 50° 均可复算。六袋坐标应有精确预期值，单测只检查数量会漏掉坐标偏移。 |
| [P0-3 镜像配对](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer.md#L501-L512) | 通过 | 对完全镜像的估计点，径向不变、切向反号。[阶段 E](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer-implementation.md#L206-L217) 已安排用 +3 mm 和 −3 mm 验证归一化后配对差为 0 mm，原始绝对误差各为 3 mm。 |
| [P0-4 揭晓时机](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer.md#L375-L389) | 通过 | [阶段 C](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer-implementation.md#L162-L180) 已规定两题整组盲测用例。第一题提交后，误差、正确线路和两种核对视角均不可用。设计稿 [§4](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer.md#L89-L94) 的“提交判断之后”建议统一为“答案揭晓之后”，实现以 §9.3 状态表为准。 |

## 2. 阶段 A 的两组验收用例

### A1　固定袋口开口端点、瞄准点和非零内收方向

[设计稿 §6.2](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer.md#L212-L219) 同时提到内沿角点和开口几何中心。内收为零时，两者未必重合。这个选择会直接改变训练答案。

以台面中心为平面原点，长宽为 2540 × 1260 mm，球径为 57.15 mm。取目标球心 $(900,500)$，瞄向右上角袋。下面只比较两种参考点的几何结果，坐标单位均为 mm。

| 参考点定义 | 袋口瞄准点 $P$ | 假想球球心 $G$ |
| --- | --- | --- |
| 两条内沿延长线交点 | (1270, 630) | (846.081, 481.056) |
| 假设袋口两端关于角平分线对称，端点直线距离 85 mm，取两端中点 | (1239.948, 599.948) | (845.171, 483.880) |

两种定义使进球线相差约 **2.975°**，假想球球心相差约 **2.967 mm**。这是参考点选择产生的差异，不能计入使用者的视觉误差。

建议沿用设计稿的开口中心定义。以下为可复现的简化几何假设，尚未经过球台实测。

- 设半长为 $a$、半宽为 $b$、开口两端的直线距离为 $w$。右上角袋端点取 $(a-w/\sqrt{2},b)$ 和 $(a,b-w/\sqrt{2})$，取中点作零内收瞄准点。其余三个角袋按轴对称生成。
- 上中袋端点取 $(-w/2,b)$ 和 $(w/2,b)$，下中袋沿长轴镜像。默认四角袋瞄准点为 $(\pm1239.948,\pm599.948)$，两中袋为 $(0,\pm630)$。计算时保留完整精度。
- 若内收为正，建议定义为从开口中点沿单位内法线向台内移动的毫米数。对右上角袋，内收 $s$ 后两轴坐标各减 $s/\sqrt{2}$。上中袋只减小 $Y$ 坐标，减量为 $s$。

验收时检查六个坐标、镜像对称、非零内收以及台面宽度变化。几何计算、合法性检查和绘制袋口应使用同一组端点。若选用内沿延长线交点，应明确命名该代理点，并相应调整预期值。

### A2　修改库边顶高后重新计算台呢高度

[设计稿 §6.1](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer.md#L198-L210) 给出了优先级，[配置样例](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer.md#L239-L245) 同时保留 36 mm 和 814 mm 两个回退值。默认台高下两种算法结果相同，需用另一台高检出固定写死 814 mm 的情况。

| 输入条件（mm） | 预期台呢离地（mm） | 预期球心离地（mm） |
| --- | ---: | ---: |
| 顶高 850，台呢与鼻沿均缺测 | 814 | 842.575 |
| 顶高 830，台呢与鼻沿均缺测 | 794 | 822.575 |
| 顶高 830，鼻沿 35，台呢缺测 | 795 | 823.575 |
| 顶高 830，鼻沿 35，实测台呢 792 | 792 | 820.575 |

建议将 814 mm 仅作为默认顶高下的派生示例。有效顶高存在时遵循设计稿的测量优先级，避免固定回退值覆盖实测输入或计算结果。上述用例验证配置规则，实际尺寸仍以测量为准。

## 3. 后续阶段的验收安排

- [B、C](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer-implementation.md#L136-L180) 已安排实际观察体验、投影往返和视角变化下的几何不变性。阶段 C 执行时，还应分别记录浮点往返和像素取整的容差及结果。
- [D、E](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer-implementation.md#L182-L217) 已区分题库筛选与几何合法性，并安排基线独立存取。固定观察限制也应覆盖标准化和迁移测试。
- [F、G](https://github.com/FanYangGenAI/Chinese-8-Ball/blob/053bb770c8bf6150784d1c2d509106292ed0977b/docs/natural-observation-aim-trainer-implementation.md#L219-L261) 已安排 IndexedDB、JSON 导入导出、刷新恢复、静态配置加载、几何测试和生产构建。验收时保留实际运行结果。

以上均可在对应阶段核验，无需扩大第一版功能范围。下一次评审重点是阶段 A 的配置解析、几何实现和测试结果。
