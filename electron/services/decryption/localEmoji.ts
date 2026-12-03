import { emojiWxgfToGif } from './emojiWxgf'
import { createHash, createDecipheriv } from 'crypto'
import { promises as fs } from 'fs'
import { join, basename } from 'path'

import { imageExtension } from './imageFormat'
export function decryptEmoji(data: Buffer, key: Buffer): Buffer | null {
  try {
    const cipher = createDecipheriv('aes-128-cbc', key, key)
    const plain = Buffer.concat([cipher.update(data), cipher.final()])
    return imageExtension(plain) || plain.subarray(0, 4).toString() === 'wxgf' ? plain : null
  } catch { return null }
}
export function deriveEmojiKey(seed: string, wxid: string): Buffer {
  return createHash('md5').update(`${seed}${wxid}EMOTICON`).digest()
}
export function accountNames(accountDir: string): string[] {
  const name = basename(accountDir)
  return [...new Set([name, name.replace(/_[a-f0-9]{4}$/i, '')])]
}

// No network and no archive fallback. Each account is scanned at most once per process.
export class LocalEmojiResolver {
  private keys = new Map<string, Promise<Buffer | null>>()
  private pending = new Map<string, Promise<string | null>>()
  constructor(private findKey: (sample: Buffer, names: string[]) => Promise<Buffer | null>) {}
  async resolve(md5: string, accountDir: string, cacheDir: string): Promise<string | null> {
    if (!/^[a-f0-9]{32}$/i.test(md5)) return null
    md5 = md5.toLowerCase()
    const id = `${accountDir}:${md5}`
    const previous = this.pending.get(id)
    if (previous) return previous
    const work = this.read(md5, accountDir, cacheDir)
    this.pending.set(id, work)
    try { return await work } finally { this.pending.delete(id) }
  }
  private async read(md5: string, accountDir: string, cacheDir: string): Promise<string | null> {
    for (const ext of ['.gif', '.png', '.webp', '.jpg', '.jpeg']) {
      const path = join(cacheDir, md5 + ext)
      try {
        const data = await fs.readFile(path)
        if (imageExtension(data) && createHash('md5').update(data).digest('hex') === md5) return path
      } catch { /* cache miss */ }
    }
    const converted = join(cacheDir, md5 + '.wxgf.gif')
    try {
      const meta = JSON.parse(await fs.readFile(converted + '.json', 'utf8'))
      const data = await fs.readFile(converted)
      if (meta.sourceMd5 === md5 && meta.sha256 === createHash('sha256').update(data).digest('hex') && imageExtension(data) === '.gif') return converted
    } catch { /* no verified conversion */ }
    // Thumb is intentionally excluded: a thumbnail must not replace the original animation.
    for (const folder of ['Persist', 'PersistStore']) {
      const path = join(accountDir, 'business', 'emoticon', folder, md5.slice(0, 2), md5)
      try {
        if ((await fs.stat(path)).size > 30 * 1024 * 1024) continue
        const raw = await fs.readFile(path)
        let data: Buffer | null = raw
        if (!imageExtension(raw)) {
          if (!this.keys.has(accountDir)) this.keys.set(accountDir, this.findKey(raw, accountNames(accountDir)).catch(() => null))
          const key = await this.keys.get(accountDir)
          data = key ? decryptEmoji(raw, key) : null
        }
        if (!data) continue
        if (data.subarray(0, 4).toString() === 'wxgf') {
          // WeChat stores a transcoded container at the original MD5 path.
          // Keep its provenance separate from the resulting GIF content hash.
          const gif = await emojiWxgfToGif(data)
          if (!gif) continue
          await fs.mkdir(cacheDir, { recursive: true })
          await fs.writeFile(converted, gif)
          await fs.writeFile(converted + '.json', JSON.stringify({ sourceMd5: md5, sha256: createHash('sha256').update(gif).digest('hex'), format: 'wxgf' }))
          return converted
        }
        if (createHash('md5').update(data).digest('hex') !== md5) continue
        const ext = imageExtension(data)
        if (!ext) continue
        await fs.mkdir(cacheDir, { recursive: true })
        const target = join(cacheDir, md5 + ext)
        await fs.writeFile(target, data)
        return target
      } catch { /* missing/unsupported local cache; caller may use existing CDN fallback */ }
    }
    return null
  }
}
