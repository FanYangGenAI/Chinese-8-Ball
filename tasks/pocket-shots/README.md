# 方案一整桌几何与局部视觉验收截图

当前页面渲染整桌，用来核对四个角袋、两个中袋和训练站位。台呢、石板和底座各是一整块，袋口、胶边和木库按各自轮廓装配，没有把四分之一桌网格镜像四次。

默认瞄准点保持不变：角袋 `(1239.948, 599.948)`，中袋 `(0, 630)`。调整台宽时，瞄准点的绝对坐标会跟着变，例如台宽 1200 mm 时角袋 y 约为 569.948，1400 mm 时约为 669.948；相对袋口的位置不变。袋角半径仍是估算值 `15 mm`。标称开口仍是 `85 mm`。角袋最窄净宽 `76.213 mm`，中袋最窄净宽 `85 mm`。石板切口也是估算值：角袋半径/深度 `48/40 mm`，中袋 `52/46 mm`。

角袋牛皮内缘仍试用袋轴半圆：半径 `48 mm`，圆心沿袋口外法线偏 `42 mm`。牛皮两端宽度试用 `70 mm`，网兜出口直径试用 `66 mm`。这些都是视觉试验值，不是厂家实测参数，后续允许校准。

## 截图

1. `01-corner-top.png`：角袋正俯视
2. `02-corner-natural.png`：角袋自然站立
3. `03-corner-low.png`：角袋贴近台面低视角
4. `04-side-top.png`：中袋正俯视
5. `05-side-natural.png`：中袋自然站立
6. `06-side-low.png`：中袋贴近台面低视角
7. `07-corner-yaml.png`：角袋 YAML 眼高和垂直 FOV 自然观察
8. `08-side-yaml.png`：中袋 YAML 眼高和垂直 FOV 自然观察
9. `09-corner-ball.png`：角袋旁放置 `57.15 mm` 标准球
10. `10-side-ball.png`：中袋旁放置 `57.15 mm` 标准球
11. `11-corner-stance.png`：角袋 `observationPose()` 真实站位带球
12. `12-side-stance.png`：中袋 `observationPose()` 真实站位带球
13. `13-overlay-corner.png`：角袋正交局部放大，标签在轮廓外，显示标称宽度、最窄净宽、碰撞边界和渲染边界
14. `14-overlay-side.png`：中袋正交局部放大，标签在轮廓外，显示标称宽度、最窄净宽、碰撞边界和渲染边界
15. `15-corner-cue-stance.png`：角袋母球侧站位，使用完整 `observationPose()` 训练相机
16. `16-side-cue-stance.png`：中袋母球侧站位，使用完整 `observationPose()` 训练相机
17. `17-corner-ortho-solid.png`：角袋正交俯视，关闭网兜、接触阴影和阴影贴图，只看几何轮廓
18. `18-corner-ortho-net.png`：角袋正交俯视，开启网兜
19. `19-corner-angle-ball.png`：角袋 45° 视角，袋口旁放置标准球
20. `20-corner-low.png`：上一轮角袋贴近台面低视角
21. `21-corner-ortho-solid.png`：角袋正交俯视无网，完整显示球台外角；此视图使用单独平行光，避免矩形灯在垂直俯视时失效
22. `22-corner-ortho-net.png`：角袋正交俯视带网
23. `23-corner-angle-ball.png`：角袋 45° 视角，袋口旁放置标准球
24. `24-corner-low.png`：角袋贴近台面低视角
25. `25-corner-natural.png`：角袋自然站立视角
26. `26-corner-outer.png`：从球台外侧斜上方观察整个牛皮包角，确认木库已经截断
27. `27-corner-stance-ball.png`：角袋站位带球，使用 `observationPose()` 实际训练相机
28. `28-corner-cue-stance.png`：角袋母球侧站位，使用完整 `observationPose()` 训练相机，包含眼位和视线目标
29. `29-side-stance-ball.png`：中袋站位带球，使用 `observationPose()` 实际训练相机
30. `30-quarter-natural.png`：上一轮四分之一球台整体检查视角。这不是训练默认自然观察。
31. `31-table-top.png`：整桌正俯视
32. `32-corner-top-right.png`：右上角袋正俯视
33. `33-corner-top-left.png`：左上角袋正俯视
34. `34-corner-bottom-right.png`：右下角袋正俯视
35. `35-corner-bottom-left.png`：左下角袋正俯视
36. `36-side-top.png`：上中袋正俯视
37. `37-side-bottom.png`：下中袋正俯视
38. `38-default-natural.png`：默认训练视角，球位为母球 `(-420, -180)`、目标球 `(360, 140)`、右上角袋
39. `39-stand-long-near.png`：从近侧长边站立观察
40. `40-stand-long-far.png`：从远侧长边站立观察
41. `41-stand-short-right.png`：从右侧短边站立观察
42. `42-stand-short-left.png`：从左侧短边站立观察

## 本轮核对点

- 核心几何保持不变：瞄准点相对袋口的位置、`85 mm` 标称开口、R15、`76.213 mm` 净宽、R48 牛皮内缘、`42 mm` 圆心偏移、`70 mm` 端宽、`66 mm` 网兜出口
- 整桌台呢越过长边中线 `12 mm`，六个袋口石板切口都按各自轮廓裁切
- 默认自然观察站位角为 `-68°`，眼位离瞄准线约 `1191 mm`，离进球线约 `1138 mm`
- 六个预设球型在默认眼位下，离瞄准线和进球线都超过 `900 mm`
- 6 个袋口的渲染胶边鼻尖都落在各自碰撞袋角轮廓上
- 矩形灯和正交补光都以台面中心为原点，四个角的木库和台呢亮度接近
- 球面不再叠加右上角补光造成的多余小亮点
