import { execFile } from 'child_process'
import { promisify } from 'util'
import { decryptEmoji, deriveEmojiKey } from './localEmoji'

// Read-only access to the local Weixin process; never write process memory or log keys.
export async function findEmoticonKey(sample: Buffer, names: string[]): Promise<Buffer | null> {
  if (process.platform !== 'win32' || process.arch !== 'x64') return null
  const koffi = (await import('koffi')).default
  const kernel = koffi.load('kernel32.dll')
  const open = kernel.func('OpenProcess', 'void*', ['uint32', 'bool', 'uint32'])
  const close = kernel.func('CloseHandle', 'bool', ['void*'])
  const query = kernel.func('VirtualQueryEx', 'size_t', ['void*', 'uintptr', 'void*', 'size_t'])
  const read = kernel.func('ReadProcessMemory', 'bool', ['void*', 'uintptr', 'void*', 'size_t', koffi.out('size_t*')])
  const { stdout } = await promisify(execFile)('tasklist', ['/FI', 'IMAGENAME eq Weixin.exe', '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000 })
  const pids = [...stdout.matchAll(/"Weixin\.exe","(\d+)"/gi)].map(m => Number(m[1]))
  const seen = new Set<string>()
  const deadline = Date.now() + 30000
  for (const pid of pids) {
    const handle = open(0x410, false, pid) // QUERY_INFORMATION | VM_READ
    if (!handle) continue
    try {
      let address = 0
      const mbi = Buffer.alloc(48)
      while (address < 0x7fffffffffff && Date.now() < deadline) {
        if (!query(handle, address, mbi, 48)) break
        const base = Number(mbi.readBigUInt64LE(0)), size = Number(mbi.readBigUInt64LE(24))
        const state = mbi.readUInt32LE(32), protect = mbi.readUInt32LE(36)
        if (base + size <= address) break
        address = base + size
        if (state !== 0x1000 || protect & 0x101 || !(protect & 0xcc)) continue
        let tail = Buffer.alloc(0)
        for (let offset = 0; offset < size && Date.now() < deadline; offset += 1024 * 1024) {
          const buf = Buffer.alloc(Math.min(1024 * 1024, size - offset)), count = [0]
          if (!read(handle, base + offset, buf, buf.length, count)) { tail = Buffer.alloc(0); continue }
          const data = Buffer.concat([tail, buf.subarray(0, count[0])])
          for (const text of [data.toString('latin1'), data.toString('utf16le'), data.subarray(1).toString('utf16le')]) {
            for (const match of text.matchAll(/(?<![0-9])[0-9]{5,10}(?![0-9])/g)) {
              const seed = match[0]
              if (Number(seed) > 0xffffffff || seen.has(seed)) continue
              seen.add(seed)
              for (const name of names) {
                const key = deriveEmojiKey(seed, name)
                // Check a single block before attempting full cache decryption.
                if (verifyHeader(sample, key) && decryptEmoji(sample, key)) return key
              }
            }
          }
          tail = Buffer.from(data.subarray(-32))
          await new Promise(resolve => setTimeout(resolve, 0))
        }
      }
    } finally { close(handle) }
  }
  return null
}
import { createDecipheriv } from 'crypto'
import { imageExtension } from './imageFormat'
function verifyHeader(sample: Buffer, key: Buffer): boolean {
  if (sample.length < 16) return false
  const cipher = createDecipheriv('aes-128-cbc', key, key)
  cipher.setAutoPadding(false)
  const header = cipher.update(sample.subarray(0, 16))
  return Boolean(imageExtension(header) || header.subarray(0, 4).toString() === 'wxgf')
}
