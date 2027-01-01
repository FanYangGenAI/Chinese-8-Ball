# 训练功能分阶段实施清单

本文把 [training-mode-implementation.md](training-mode-implementation.md) 落成可勾选的阶段和待办。本稿只用于审阅，确认前不改训练页、API 或数据库。确认后按 T0 → T1 → T2 → T3 → T4 开工；前一阶段未通过，不进入后一阶段。

规格冲突时，以实施方案为准。袋口碰撞、瞄准点和幽灵球几何保持冻结，训练只复用现有 [`packages/geometry`](../packages/geometry)。

## 开工门槛

- [ ] Fan 与 Claude 确认 [training-mode-implementation.md](training-mode-implementation.md) 第 15 节已拍板事项
- [ ] 确认本文阶段划分、验收项和提交粒度
- [ ] 确认前不开始写训练代码

## 全程约束

- 不改袋口瞄准点、净宽、R15、牛皮、网兜出口和碰撞轮廓
- 不改 `ghostBallCenter`、`shotGeometry`、`cutAngleDeg`
- 页面和 API 都不另写一套瞄准公式
- 作答阶段不显示正确假想球、正确瞄准线或辅助线
- 训练达标率不复用 `coreErrors().judgedCorrect`
- 代码、标识符和注释用英文；文档用中文
- 每完成一个可验收阶段就提交并推送

## 阶段 T0：左右切与默认球位

目标：预设标签与真实左右切一致，默认球位不再标成直线球；母球坐标和已验收截图保持不变。

### 待办

- [ ] 在训练布局里写明：沿母球前进方向看，目标球往左走为左切，往右走为右切
- [ ] 翻转 [`apps/web/src/training-layout.ts`](../apps/web/src/training-layout.ts) 中 `cueForCut` 的正负号
- [ ] 同步改五个预设标签：`small-angle` 改为右切，`half-ball` / `thin-cut` / `side-pocket` 改为左切，`object-near-rail` 改为右切
- [ ] `DEFAULT_LAYOUT` 改为左切约 `5.7°`，不改当前默认球位坐标
- [ ] 增加左右切判定函数：用瞄准方向与进球方向的叉积符号，不看 `cutSide` 字段本身
- [ ] 更新 [`apps/web/tests/observation.test.ts`](../apps/web/tests/observation.test.ts)：覆盖五个预设和默认球位的合法性、切角、左右方向，以及默认眼位离瞄准线和进球线的距离
- [ ] 跑 geometry 62 项、web 测试和两个包的类型检查

### 验收

- 五个预设的标签与叉积判定的左右切一致
- 默认球位实测切角约 `5.7°`，标注为左切
- 预设母球坐标与当前已验收值一致
- 测试不只检查 `cutSide` 字段

### 建议提交

`fix: correct left-right cut labels without moving preset balls`

## 阶段 T1：观察与入位

目标：训练页默认进入自由观察；支持蹲下；能判定并吸附到入位点。本阶段只验收“可放置”开关，不验收真正落点。

### 待办

- [ ] 把核对视图收到开发入口；训练默认画面改为自由观察，不再默认整桌正俯视
- [ ] 扩展 [`apps/web/src/camera/observation.ts`](../apps/web/src/camera/observation.ts)：眼高范围 `980 mm` 到当前站立眼高，允许降低视线俯仰
- [ ] 作答前自由观察限制为：眼睛在球台外框之外，眼高在蹲下下限与站立上限之间
- [ ] 实现入位点：位于“目标球到母球”延长线上，母球后方 `700 mm`，允许眼睛在台面上方
- [ ] 实现“回到入位”吸附，不改变球位
- [ ] 实现手动入位判定：横向 `<= 80 mm`，朝向 `<= 4°`，母球后方 `500–1000 mm`
- [ ] 未入位时关闭“可放置”；入位后打开。本阶段可以没有真正的放置交互
- [ ] 作答前不提供基础观察、瞄准线观察、俯视核对按钮
- [ ] 不复用现有 `aim-line` 相机去做入位
- [ ] 补相机与入位测试：眼高上下限、台外约束、吸附位置、容差边界

### 验收

- 站立上限仍是眼高，蹲下后俯视角明显变化
- 作答前不能把眼睛移进台内或球的正上方
- 侧面观察时“可放置”为关闭
- 点击“回到入位”后眼睛落在母球后方约 `700 mm`，且“可放置”为打开
- 入位不使用正确瞄准线，也不走现有 `aim-line` 模式

### 建议提交

`feat: add crouch observation and address-gated placement readiness`

## 阶段 T2：摆球、放置与练习揭晓

目标：能自由摆球或按近中远台抽题；入位后放置估计点；练习确认后立即复位校准。

### 待办

- [ ] 增加训练状态机，按题复位揭晓状态，替换页面里一旦为真就不再复位的 `revealed`
- [ ] 支持拖放母球和目标球，并选择六个目标袋之一
- [ ] 开题前调用 `checkLayoutLegality`，非法球位不能开始作答
- [ ] 近中远台按半开区间抽题：`[300, 700)`、`[700, 1300)`、`[1300, +∞)` mm
- [ ] 抽题同时检查合法性和切角上限 `60°`；自由摆球不设切角上限
- [ ] 固定种子抽题设置重抽上限，失败时明确提示
- [ ] 鼠标射线与球心高度平面求交，只做粗放置
- [ ] 方向键按台面坐标微调：每次 `1 mm`，`Shift` 为 `5 mm`，方向以入位视线前后左右为准
- [ ] 放置后允许停在入位点升降眼高再微调，并记录确认时眼高
- [ ] 练习模式显示与真球等大的半透明假想球；作答前仍不显示正确假想球
- [ ] 练习确认后进入复位校准：显示估计点、正确假想球、进球线、正确瞄准线、估计瞄准线和两点连线
- [ ] 误差面板展示球心位置误差、径向误差、切向误差、方向角、瞄准方向误差、偏厚偏薄和 `thickness_delta`
- [ ] 复位校准允许靠近、远离、蹲下和俯视；若提供瞄准线视角，先修正现有 `aim-line` 偏离
- [ ] 专项预设入口接上 T0 修正后的布局
- [ ] 补放置、微调、合法性和练习揭晓测试

### 验收

- 作答前看不到正确假想球和辅助线
- 未入位不能放置；入位后可粗放和毫米微调
- 非法球位不能开题；抽到的近中远台题切角不超过 `60°`
- 练习确认后能看出毫米差和角度差
- 方向角未定义时不显示成 `0°`

### 建议提交

`feat: add free ball layout and practice reveal calibration`

## 阶段 T3：十次盲测

目标：一次 10 题盲测。第 10 题确认前不给任何答案线索；全部完成后统一分析。

### 待办

- [ ] 增加十次盲测入口，开始前提示中途刷新视为本场作废
- [ ] 用固定种子生成 10 道不同球位：近/中/远 `3 / 4 / 3`
- [ ] 切角配比约为 `0–15°` 两题、`15–35°` 四题、`35–60°` 四题
- [ ] 左切和右切各半，直线球不计左右；左右切用叉积符号记录
- [ ] 盲测落点只用小十字或小圆点，不显示等大假想球
- [ ] 每题确认后只进入下一题，不显示真值、辅助线、误差或达标率
- [ ] 盲测中关闭俯视、基础观察、瞄准线观察和全部核对按钮
- [ ] 第 10 题确认后给出 `5 / 10 / 15 mm` 三档达标率，主阈值 `10 mm`
- [ ] 汇总平均绝对误差、有符号均值、标准差，以及近中远台和左右切分组
- [ ] 方向角或瞄准方向误差未定义的题从对应汇总中排除，并显示有效题数
- [ ] 报告注明成绩含操作误差，且单场分组结果只作参考
- [ ] 全部完成后才允许逐题进入复位校准
- [ ] 增加自动测试：第 1 到第 9 题确认后，页面文字和场景中都没有真值、误差或辅助线

### 验收

- 10 题球位互不相同，并满足距离、切角和左右配比
- 第 9 题确认后仍看不到任何答案线索
- 盲测中无法进入俯视、基础观察或核对按钮
- 满 10 题后的汇总数字与逐题记录一致
- 中途刷新后本场作废，不显示已揭晓成绩

### 建议提交

`feat: add ten-trial blind test without early answers`

## 阶段 T4：本机数据库

目标：先把十次盲测整场写入本机 PostgreSQL，再追加练习记录。API 只校验和入库，不重算几何。

### 待办

- [ ] 新增 Docker Compose，PostgreSQL 端口只绑定 `127.0.0.1`
- [ ] 用本地环境变量提供数据库连接，不把密码写入仓库
- [ ] 在 [`packages/schemas`](../packages/schemas) 新增训练记录契约，不复用视频用的 `Session` / `Clip`
- [ ] 建立 `training_session` 与 `training_trial`，字段覆盖实施方案第 11 节
- [ ] FastAPI 提供整场写入和按 UUID 回读；按 UUID 幂等，一场测试一个事务
- [ ] API 只校验格式、题数和汇总一致性
- [ ] [`apps/web/vite.config.ts`](../apps/web/vite.config.ts) 把 `/api` 代理到本机 API
- [ ] 盲测完成后由网页生成场次 UUID 并提交；失败时保留当场结果并允许重试
- [ ] 盲测入库通过后，再做练习记录逐题追加，`mode` 与盲测分开
- [ ] 练习成绩不计入盲测达标率
- [ ] 补 API 测试：幂等重试、题数不符、汇总不一致、回读字段

### 验收

- 完成一次 10 题测试后，数据库中有 1 条 session 和 10 条 trial
- 同一 UUID 重试不会写出第二场
- 断开 API 时页面提示入库失败，但不丢失当场分析结果
- 练习记录可在盲测入库之后追加，且不改写盲测达标率

### 建议提交

1. `feat: persist blind-test results to local postgres`
2. `feat: persist practice trials after blind-test storage`

## 阶段收尾

- [ ] 更新 [README.md](../README.md)：训练页入口、本机数据库启动方式和代理路径
- [ ] 更新 [architecture.md](architecture.md)：训练记录改走本地 API 与 PostgreSQL
- [ ] 按真实使用路径做浏览器验收：自由观察、入位、练习揭晓、十次盲测
- [ ] 确认袋口几何核对入口仍只在开发入口可达
- [ ] 跑 geometry 测试、web 测试、API 测试和类型检查

## 建议提交顺序

1. `docs: add training-mode phases and todo list`
2. `fix: correct left-right cut labels without moving preset balls`
3. `feat: add crouch observation and address-gated placement readiness`
4. `feat: add free ball layout and practice reveal calibration`
5. `feat: add ten-trial blind test without early answers`
6. `feat: persist blind-test results to local postgres`
7. `feat: persist practice trials after blind-test storage`
8. `docs: update trainer startup and local database notes`

## 审阅时请确认

1. 阶段是否仍按 T0 到 T4，且 T1 不验收真正落点
2. T4 是否先盲测入库、后练习入库
3. 每阶段的建议提交是否需要再拆
4. 收尾文档是否包含 README 和 architecture
