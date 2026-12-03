const { transformSync } = require('esbuild')
const { createRequire } = require('node:module')
const fs = require('node:fs'), path = require('node:path')
const root = path.resolve(__dirname, '../electron/services/decryption')
const modules = new Map()
// Real implementations; only Electron/config/database integration is replaced.
function load(name) {
  const file = path.join(root, name + '.ts')
  if (modules.has(file)) return modules.get(file).exports
  const mod = { exports: {} }; modules.set(file, mod)
  const nativeRequire = createRequire(file)
  const requireModule = id => {
    if (id === 'electron') return { app: {}, BrowserWindow: {} }
    if (id === '../config') return { ConfigService: class { get() { return false } } }
    if (id === '../wcdbService') return { wcdbService: {} }
    if (id.startsWith('./')) return load(id.slice(2))
    return nativeRequire(id)
  }
  const { code } = transformSync(fs.readFileSync(file, 'utf8'), { loader: 'ts', format: 'cjs', target: 'node20' })
  Function('require', 'module', 'exports', '__filename', '__dirname', code)(requireModule, mod, mod.exports, file, root)
  return mod.exports
}
module.exports = { load }
