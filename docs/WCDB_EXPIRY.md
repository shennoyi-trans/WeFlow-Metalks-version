# Windows x64 WCDB 到期检查修复

2026-11-28：按用户要求取消到期拦截，不再设置新的截止日期。

## 定位与实现

对比旧安装目录 `D:\program files\WeFlow` 的 DLL 和当前开发目录的 DLL，确认旧版本修改的是 `wcdb_api.dll` 内的日期；旧版同时含有独立的上报函数修改。本次仅处理到期分支。

当前源文件：`resources/wcdb/win32/x64/wcdb_api.dll`。

- `InitProtection` 文件偏移 `0x80575`：`7e0a` 改为 `eb0a`，始终进入原有未到期初始化路径。
- `wcdb_init` 文件偏移 `0xe3887`：`0f8e30010000` 改为 `90e930010000`，保留相同指令终点和跳转目的地，始终进入未到期返回路径。
- 两处共改变 3 字节；时间读取代码仍存在，但时间比较结果不再拦截初始化。

原始 SHA256：`6915913a3a9930694e5c821bf58841e17bbad0f56691e307674fb0e31e9d44b8`

修复 SHA256：`8dd968316c80f3daaae369d03b493c5abb0e2fff6b8dc8a58d73fe10499ed1e0`

原始备份位于 `.cache/native-patches/<原始 SHA256>.dll`。

## 后续打包

`package.json` 的 `build.beforePack` 调用 `scripts/patch-wcdb-expiry.cjs`，适用于当前 Windows x64 DLL。直接调用 electron-builder 也会执行。脚本校验整个原始文件哈希及目标字节，支持重复执行；若上游替换 DLL，必须重新分析其分支位置，不能沿用旧偏移。

只验证，不修改：

```powershell
node scripts/patch-wcdb-expiry.cjs --check
node --test scripts/patch-wcdb-expiry.test.cjs
```

## 原生验证

`verify-wcdb-init.cjs` 必须通过 Electron 或 WeFlow 的 RunAsNode 模式启动。直接使用 node.exe 会触发 DLL 原有的宿主进程检查，返回 -1006；旧安装版也是如此。

```powershell
$env:ELECTRON_RUN_AS_NODE = '1'
& .\node_modules\electron\dist\electron.exe .\scripts\verify-wcdb-init.cjs
Remove-Item Env:ELECTRON_RUN_AS_NODE
```

当前系统日期下，原始 DLL 的 InitProtection 返回 -101。修复后 InitProtection、wcdb_init、wcdb_shutdown 均返回 0。验证不打开用户聊天数据库，也不更改系统时间。
