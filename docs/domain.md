# 领域模型

多机位分析的基本单位是一次练球，而不是单个视频文件。同一次练习由多台设备同时拍摄，系统需要先对齐，再重建到同一张球台上。

## 核心对象

### Session

一次练球。包含多台相机、多路视频，以及后续对齐结果和击球列表。

### Clip

一台设备拍下的一段视频。记录设备、文件位置、时长、标称帧率和可选的开始时间。文件时间戳只能作为弱同步信号。

### Camera

一路机位。`role` 用来区分俯拍、侧拍、出杆特写、球员视角等。内外参字段已预留，骨架阶段不计算。

### SyncMarker

多路视频对齐的依据。预留：

- `impact_audio`：击球声
- `visual_flash`：画面闪断或同步灯
- `trajectory_correlation`：球轨迹互相关
- `file_timestamp`：文件时间戳，弱信号
- `manual`：人工对齐

### Shot

同步时间线上的一杆球。后续技术分析都挂在 Shot 上，而不是挂在某一路原始视频的本地时间上。

## 处理顺序

```mermaid
flowchart LR
  clips[MultiDeviceClips] --> session[Session]
  session --> sync[TimeSync]
  sync --> calib[TableCalibration]
  calib --> recon[SharedTableState]
  recon --> report[TechniqueReport]
```

1. 多设备视频进入同一个 Session。
2. 用 SyncMarker 对齐到同一时间线。
3. 以球台尺寸为参照做机位标定。
4. 重建共享的球台状态。
5. 按 Shot 输出技术细节。

## 坐标系

球台中心为原点：

- `+X` 沿长边
- `+Y` 沿短边
- `+Z` 向上

参考尺寸见 `packages/geometry`。这些数值是骨架占位，后续可按实际球台标定。

## 契约位置

JSON Schema 位于 `packages/schemas/schemas/`：

- `session.schema.json`
- `clip.schema.json`
- `camera.schema.json`
- `sync-marker.schema.json`
- `shot.schema.json`
