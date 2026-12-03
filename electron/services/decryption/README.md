# 解密工具

WeFlow 的图片解密、表情缓存解密及各平台密钥获取实现统一放在本目录。
聊天、预加载、HTTP 和导出服务直接引用本目录模块，旧目录不保留重复实现。

| 模块 | 职责 |
| --- | --- |
| imageDecryptService.ts | 普通聊天图片定位、缓存、DAT 解密、静态图片转换 |
| nativeImageDecrypt.ts | 原生 DAT 插件加载与调用，保留 JS 回退 |
| localEmoji.ts | 本地表情缓存查找、AES-CBC 解密、校验与去重 |
| emoticonKey.ts | Windows 微信进程只读表情密钥获取 |
| keyService.ts / keyServiceMac.ts / keyServiceLinux.ts | 各平台原有数据库/图片密钥获取 |
| imageFormat.ts | 图片格式识别，共用于 DAT、表情及密钥验证 |
| wxgf.ts | wxgf 原始 HEVC 流提取、NALU 解析与静态图片候选生成 |
| ffmpeg.ts | 统一可执行文件定位、子进程运行、超时、输出限制与失败回调 |
| emojiWxgf.ts | 动画输出策略：使用公共解析/执行器，将完整流转为 GIF |

数据库密钥、普通图片密钥、表情密钥继续使用各自的算法。
静态图片保留候选组及 frame0/frame1/frame5 回退；动画从首个 VPS 保留原始流，避免重组丢失帧或误识别 wxgf 元数据。
ffmpeg 的依赖和打包路径由公共模块管理。数据库访问服务 wcdbService 与原生 DLL 资源路径保持原位置。

## 回归

```powershell
node --test scripts/test-shared-decryption.cjs scripts/test-local-emoji.cjs scripts/test-export-timeline.cjs
```

10 项通过，覆盖普通 DAT XOR、AES/raw/XOR 混合解密、错误密钥拒绝、wxgf 起始码、单帧图片与多帧表情、转换失败/超时/大小上限、离线缓存、错误缓存拒绝、导出文件复用与消息标识。

可选真实缓存验证（不读取档案或联网）：

```powershell
node scripts/verify-local-emoji.cjs ACCOUNT_DIR IDS_JSON NEW_OUTPUT_DIR
```

IDS_JSON 是表情 MD5 数组，输出目录须不存在，以保证实际执行解密而非命中旧转换缓存。密钥仅在进程内存中使用。

2026-11-25 本机验证：380/380 恢复，351 GIF、28 PNG、1 JPEG；142 个动画；输出与重构前逐文件一致。
初次直接重组 NALU 时有 11 个缓存转换失败；原因是 wxgf 头部元数据包含伪起始码，改为共享原始 VPS 流提取后全部通过。

未修改前端源代码。前端 typecheck、Vite 构建、Windows 目录打包通过。完整 tsconfig.node 检查仍有其他模块已有报错；本目录的 Buffer 类型及 Linux 回调参数类型错误已一并修正。
