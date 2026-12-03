export function imageExtension(data: Buffer): string | null {
  if (data.subarray(0, 6).toString() === 'GIF89a' || data.subarray(0, 6).toString() === 'GIF87a') return '.gif'
  if (data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return '.png'
  if (data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return '.jpg'
  if (data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP') return '.webp'
  return null
}
