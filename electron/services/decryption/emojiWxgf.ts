import { extractWxgfHevcStream } from './wxgf'
import { runFfmpeg } from './ffmpeg'

// All NALUs retain the animation; still-image candidates intentionally select one group.
export async function emojiWxgfToGif(data: Buffer): Promise<Buffer | null> {
  if (data.subarray(0, 4).toString() !== 'wxgf') return null
  const stream = extractWxgfHevcStream(data)
  if (!stream) return null
  return runFfmpeg(['-f', 'hevc', '-i', 'pipe:0', '-f', 'gif', 'pipe:1'], {
    input: stream
  })
}
