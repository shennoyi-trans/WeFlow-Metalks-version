const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const root = path.resolve(__dirname, '..')
const target = path.join(root, 'resources/wcdb/win32/x64/wcdb_api.dll')
const expectedOriginal = '6915913a3a9930694e5c821bf58841e17bbad0f56691e307674fb0e31e9d44b8'
const patches = [
  // Keep initialization intact; always take its non-expired branch.
  { offset: 0x80575, before: '7e0a', after: 'eb0a', name: 'InitProtection' },
  // NOP + JMP keeps the instruction end and the original relative destination.
  { offset: 0xe3887, before: '0f8e30010000', after: '90e930010000', name: 'wcdb_init' },
]
const hash = data => crypto.createHash('sha256').update(data).digest('hex')
function inspect(data) {
  const original = Buffer.from(data)
  const applied = patches.map(patch => {
    const before = Buffer.from(patch.before, 'hex'), after = Buffer.from(patch.after, 'hex')
    const actual = data.subarray(patch.offset, patch.offset + before.length)
    if (!actual.equals(before) && !actual.equals(after)) throw Error(`Unsupported DLL bytes at ${patch.name}; refusing patch`)
    before.copy(original, patch.offset)
    return actual.equals(after)
  })
  if (hash(original) !== expectedOriginal) throw Error('Unsupported wcdb_api.dll version/hash; compare the new DLL before updating this patch')
  return applied.every(Boolean)
}
function patchFile(file = target, checkOnly = false) {
  const data = fs.readFileSync(file)
  if (inspect(data)) return { changed: false, sha256: hash(data) }
  if (checkOnly) throw Error('wcdb_api.dll still has expiry checks')
  const backup = path.join(root, '.cache/native-patches', `${expectedOriginal}.dll`)
  fs.mkdirSync(path.dirname(backup), { recursive: true })
  if (!fs.existsSync(backup)) fs.writeFileSync(backup, data, { flag: 'wx' })
  for (const patch of patches) Buffer.from(patch.after, 'hex').copy(data, patch.offset)
  if (!inspect(data)) throw Error('Patch verification failed')
  fs.writeFileSync(file, data)
  if (!inspect(fs.readFileSync(file))) throw Error('Written DLL verification failed')
  return { changed: true, sha256: hash(data), backup }
}
// electron-builder also calls this when invoked directly, keeping future packages fixed.
module.exports = async context => {
  if (context.electronPlatformName === 'win32' && context.arch === 1) console.log('WCDB expiry patch:', patchFile())
}
module.exports.patchFile = patchFile
module.exports.inspect = inspect
module.exports.patches = patches
if (require.main === module) console.log(JSON.stringify(patchFile(process.argv[2] && !process.argv[2].startsWith('--') ? path.resolve(process.argv[2]) : target, process.argv.includes('--check'))))
