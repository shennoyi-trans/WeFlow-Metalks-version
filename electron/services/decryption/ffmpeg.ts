import { spawn } from 'child_process'
import { existsSync, readFileSync, statSync } from 'fs'
import { createRequire } from 'module'
import { join } from 'path'

export function getFfmpegPath(): string {
  const executable = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  const candidates: string[] = []
  try {
    const load = createRequire(typeof __filename === 'string' ? __filename : join(process.resourcesPath || process.cwd(), 'app.asar', 'package.json'))
    const bundled = load('ffmpeg-static')
    if (typeof bundled === 'string') candidates.push(bundled.includes('app.asar.unpacked') ? bundled : bundled.replace('app.asar', 'app.asar.unpacked'))
  } catch { /* Try explicit development and packaged paths next. */ }
  candidates.push(join(process.cwd(), 'node_modules', 'ffmpeg-static', executable))
  if (process.resourcesPath) candidates.push(join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', executable))
  return candidates.find(path => existsSync(path)) || 'ffmpeg'
}

type ConversionOptions = {
  executable?: string
  input?: Buffer
  outputPath?: string
  timeoutMs?: number
  maxBytes?: number
  onFailure?: (message: string) => void
}

// Common bounded process lifetime for still-image and animated-sticker conversion.
export function runFfmpeg(args: string[], options: ConversionOptions = {}): Promise<Buffer | null> {
  return new Promise(resolve => {
    const chunks: Buffer[] = []
    let stderr = Buffer.alloc(0)
    const maxBytes = options.maxBytes ?? 30 * 1024 * 1024
    let size = 0, done = false
    const child = spawn(options.executable || getFfmpegPath(), [
      '-hide_banner', '-loglevel', 'error', '-threads', '1', ...args
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    const finish = (value: Buffer | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(value)
    }
    const fail = (message: string) => { if (!done) options.onFailure?.(message); finish(null) }
    const timer = setTimeout(() => { child.kill(); fail('ffmpeg conversion timed out') }, options.timeoutMs ?? 20000)
    child.stderr.on('data', (chunk: Buffer) => { stderr = Buffer.concat([stderr, chunk]).subarray(-65536) })
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBytes) { child.kill(); fail('ffmpeg output limit exceeded') } else chunks.push(chunk)
    })
    child.on('error', error => fail(error.message))
    child.on('close', code => {
      if (done) return
      if (code !== 0) return fail(stderr.toString().trim() || `ffmpeg exit ${code}`)
      try {
        if (options.outputPath) {
          if (statSync(options.outputPath).size > maxBytes) return finish(null)
          const data = readFileSync(options.outputPath)
          return finish(data.length ? data : null)
        }
        finish(size ? Buffer.concat(chunks) : null)
      } catch { finish(null) }
    })
    child.stdin.on('error', () => { /* Process close/error determines the result. */ })
    child.stdin.end(options.input)
  })
}
