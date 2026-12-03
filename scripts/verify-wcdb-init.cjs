const koffi = require('koffi'), path = require('node:path')
// Run with ELECTRON_RUN_AS_NODE=1 using electron.exe or WeFlow.exe.
// The native library rejects node.exe independently of its expiry checks.
const target = path.resolve(process.argv[2] || path.join(__dirname, '../resources/wcdb/win32/x64/wcdb_api.dll'))
const dependencyArg = process.argv.find(arg => arg.startsWith('--dependencies='))
const directory = dependencyArg ? path.resolve(dependencyArg.slice('--dependencies='.length)) : path.dirname(target)
const kernel = koffi.load('kernel32.dll')
kernel.func('bool SetDllDirectoryW(str16 path)')(directory)
const lib = koffi.load(target)
const protection = lib.func('int32 InitProtection(const char* resourcePath)')(directory)
const result = { protection }
if (protection === 0) {
  result.init = lib.func('int32 wcdb_init()')()
  result.shutdown = lib.func('int32 wcdb_shutdown()')()
}
console.log(JSON.stringify(result))
process.exit(process.argv.includes('--expect-expired') ? (protection === -101 ? 0 : 1) : (protection === 0 && result.init === 0 ? 0 : 1))
