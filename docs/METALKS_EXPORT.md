# WeFlow 聊天媒体与通话时间索引

在「导出」中选择会话、日期范围和媒体，填写「压缩包名称」。一次任务生成一个 ZIP，例如 `大学同学_20260101-20260331.zip`。单日只写一个日期，「全部时间」按实际消息的首末日期命名，重名自动追加序号。包内 `conversations/` 保存详细 JSON、时间线和原件，额外选择的阅读格式保存在 `formats/`。在 Metalks「导入微信对话」直接选这个 ZIP。

每条已选媒体消息对应一行 JSON。公共字段包括版本号 `schemaVersion: 1`、会话 ID、原始本地与服务端消息 ID、发送人、收发方向、消息类型、Unix 秒数和 UTC 时间。消息 ID 按字符串保存。导入器应优先用详细 JSON 的 `platformMessageId` 对应索引的 `serverId`。正文的 `localId` 可以是导出序号。

图片、语音、视频和文件使用带 UTC 时间与消息标识摘要的文件名。表情按文件 SHA-256 命名，相同内容共用一份文件。重复发送同一文件时，每次发送都有自己的索引记录。已选但缺少原件的消息使用 `availability: "unavailable"`、`relativePath: null`。缺少时间的消息使用 `timestamp: null` 和 `unknown-time` 文件名前缀。

语音和视频通话单独记为 `type: "call"`。其中 `call.kind` 指明类型，`status` 记录接听、未接、取消、拒绝、忙线或其他设备接听，`durationSeconds` 来自微信提示，`summary` 保留原提示。无法判定的类型或状态写为 `unknown`。普通会话导出包含这些事件，语音或视频专项导出只包含对应类型的通话。通话事件记录的是通话历史。

## 源码与验证

本分支基于官方历史提交 `93d46a3183b98bfe5073ea89ecaa32a4f80f79d3`。该快照的 package.json 标记为 4.3.0，官方发布工作流会按标签替换版本号。实现沿用之前针对 Windows 4.5.1 安装包验证过的 v1 索引协议。

- `electron/services/exportTimeline.ts` 负责文件名、通话解析和 JSONL 写入。
- `electron/services/exportService.ts` 将各格式实际输出的媒体路径传给索引写入器，保证正文、索引与磁盘路径一致。
- 安装锁文件中的开发依赖后，运行 `node --test scripts/test-export-timeline.cjs`。用例通过正常导出入口运行，使用合成消息和临时目录，无需微信账户。


## 离线表情（2026-11-25）

表情导出默认只读本机：先验证 WeFlow 的原图缓存，再查当前账号的 `business/emoticon/Persist` 和 `PersistStore`。无需档案目录或 CDN。微信须登录运行，以便只读提取账号表情密钥；密钥仅缓存在进程内存，不写日志、配置或导出包。每个账号每个导出进程最多扫描一次，扫描限时 30 秒。未找到密钥时可在微信登录后重新启动 WeFlow 再导出。

原始 PNG/JPEG/GIF/WebP 校验 MD5 后原样复制；微信的 wxgf 容器解密后用内置 ffmpeg 转为多帧 GIF，并为转换缓存记录来源 MD5 与结果 SHA-256。不拿 Thumb 缩略图冒充原图。缓存已被微信清理、格式不支持或解码失败时，索引继续标记 unavailable。默认不尝试下载；确需恢复旧版 CDN 回退时，可在启动进程前显式设置 `WEFLOW_EMOJI_ALLOW_NETWORK=1`。

表情文件复用不合并消息：每次发送的时间、发送者、serverId 和索引记录保留。PNG/GIF 相同字节对应同一导出路径，重新读取时 Metalks 仍能重建每一条消息。

验证：`node --test scripts/test-local-emoji.cjs scripts/test-export-timeline.cjs`；`npx vite build`。本机实测缺失表情涉及的 380 个缓存全部解码成功，对应 2689 条消息；142 个结果含多帧动画。未改写旧 ZIP。

账号缓存的密钥派生算法参考：https://github.com/yanyanbabyi/Wechat-Emoticon-Parser-fix （实现为本项目独立 TypeScript 代码）。

### 解密模块统一目录（2026-11-25）

图片、表情和各平台密钥获取已集中至 `electron/services/decryption`。共用格式识别、wxgf 流解析与 ffmpeg 执行器；静态图片与动画分别保留 JPEG/GIF 输出策略。目录职责、兼容性验证及测试命令见该目录 README.md。

### 其他设备接听的通话

在同一会话本次导出的通话中，按微信房间号匹配两条记录。第一条须为其他设备接听，第二条须带微信明确显示的通话时长。要求类型相同、房间号唯一配对，且事件间隔与时长相差不超过两秒。时间线在第一条保留原提示，补入 durationSeconds、answerEventTimeUtc 和 endEventTimeUtc。后两个字段是接听和结束消息的 UTC 时间，精度到秒。两条原消息都保留，统计通话次数时应避免对同一通话重复计数。时间线不写入房间号。缺少配对时不推算时长。

微信显示“通话中断”时，导出保留原提示，结束消息的状态为 `interrupted`。提示中明确给出分秒或时分秒时，导出器会读取时长，并按上面的规则补全对应的接听消息。没有时长或时间格式无效时，只保留中断状态和原文。导出时无需选择媒体文件。
