const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { inspect, patches, patchFile } = require('./patch-wcdb-expiry.cjs')
const patched = fs.readFileSync(path.join(__dirname, '../resources/wcdb/win32/x64/wcdb_api.dll'))
const original = Buffer.from(patched)
for (const p of patches) Buffer.from(p.before, 'hex').copy(original, p.offset)
test('both expiry branches are unconditional with unchanged destinations', () => {
  assert.equal(inspect(patched), true)
  assert.equal(inspect(original), false)
  assert.equal(patched[0x80575], 0xeb)
  assert.equal(0x80575 + 2 + patched.readInt8(0x80576), 0x80581)
  assert.deepEqual([...patched.subarray(0xe3887, 0xe3889)], [0x90, 0xe9])
  assert.equal(0xe3887 + 6 + patched.readInt32LE(0xe3889), 0xe39bd)
  assert.equal(patched.reduce((n, b, i) => n + (b !== original[i]), 0), 3)
})
test('patch original DLL and verify idempotence without altering other bytes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weflow-expiry-test-'))
  const file = path.join(dir, 'wcdb_api.dll')
  try {
    fs.writeFileSync(file, original)
    assert.throws(() => patchFile(file, true), /still has expiry/)
    assert.equal(patchFile(file).changed, true)
    assert.deepEqual(fs.readFileSync(file), patched)
    assert.equal(patchFile(file).changed, false)
    assert.equal(patchFile(file, true).changed, false)
  } finally { fs.unlinkSync(file); fs.rmdirSync(dir) }
})
test('unknown versions and unexpected branch bytes fail closed', () => {
  const unknown = Buffer.from(patched)
  unknown[0x1000] ^= 1
  assert.throws(() => inspect(unknown), /version\/hash/)
  unknown[0x80575] = 0xcc
  assert.throws(() => inspect(unknown), /Unsupported DLL bytes/)
})
