// Keep the original byte stream from its first VPS, including every animation frame.
// wxgf metadata can contain apparent start codes before the actual HEVC stream.
export function extractWxgfHevcStream(buffer: Buffer): Buffer | null {
  if (buffer.subarray(0, 4).toString() !== 'wxgf') return null
  const start = buffer.indexOf(Buffer.from([0, 0, 1, 0x40, 1]), 4)
  if (start < 0) return null
  return buffer.subarray(start > 4 && buffer[start - 1] === 0 ? start - 1 : start)
}

// Shared wxgf HEVC extraction. Group candidates suit still images; animation uses all NALUs.
export function buildWxgfHevcCandidates(buffer: Buffer): Array<{ name: string; data: Buffer }> {
    const units = extractHevcNaluUnits(buffer)
    const candidates: Array<{ name: string; data: Buffer }> = []

    const addCandidate = (name: string, data: Buffer | null | undefined): void => {
      if (!data || data.length < 100) return
      if (candidates.some((item) => item.data.equals(data))) return
      candidates.push({ name, data })
    }

    // 1) 优先尝试按 VPS(32) 分组后的候选流
    const vpsStarts: number[] = []
    for (let i = 0; i < units.length; i += 1) {
      const unit = units[i]
      if (!unit || unit.length < 2) continue
      const type = (unit[0] >> 1) & 0x3f
      if (type === 32) vpsStarts.push(i)
    }
    const groups: Array<{ index: number; data: Buffer; size: number }> = []
    for (let i = 0; i < vpsStarts.length; i += 1) {
      const start = vpsStarts[i]
      const end = i + 1 < vpsStarts.length ? vpsStarts[i + 1] : units.length
      const groupUnits = units.slice(start, end)
      if (groupUnits.length === 0) continue
      let hasVcl = false
      for (const unit of groupUnits) {
        if (!unit || unit.length < 2) continue
        const type = (unit[0] >> 1) & 0x3f
        if (type === 19 || type === 20 || type === 1) {
          hasVcl = true
          break
        }
      }
      if (!hasVcl) continue
      const merged = mergeHevcNaluUnits(groupUnits)
      groups.push({ index: i, data: merged, size: merged.length })
    }
    groups.sort((a, b) => b.size - a.size)
    for (const group of groups) {
      addCandidate(`group_${group.index}`, group.data)
    }

    addCandidate('original_vps_stream', extractWxgfHevcStream(buffer))

    // 2) 全量扫描提取流
    addCandidate('scan_all_nalus', mergeHevcNaluUnits(units))

    // 3) 兜底：直接跳过 wxgf 头喂 ffmpeg
    addCandidate('raw_skip4', buffer.subarray(4))

    return candidates
  }

export function mergeHevcNaluUnits(units: Buffer[]): Buffer {
    if (!Array.isArray(units) || units.length === 0) return Buffer.alloc(0)
    const merged: Buffer[] = []
    for (const unit of units) {
      if (!unit || unit.length < 2) continue
      merged.push(Buffer.from([0x00, 0x00, 0x00, 0x01]))
      merged.push(unit)
    }
    return Buffer.concat(merged)
  }

export function extractHevcNaluUnits(buffer: Buffer): Buffer[] {
    const starts: number[] = []
    let i = 4
    while (i < buffer.length - 3) {
      const hasPrefix4 = buffer[i] === 0x00 && buffer[i + 1] === 0x00 &&
        buffer[i + 2] === 0x00 && buffer[i + 3] === 0x01
      const hasPrefix3 = buffer[i] === 0x00 && buffer[i + 1] === 0x00 &&
        buffer[i + 2] === 0x01
      if (hasPrefix4 || hasPrefix3) {
        starts.push(i)
        i += hasPrefix4 ? 4 : 3
        continue
      }
      i += 1
    }
    if (starts.length === 0) return []

    const units: Buffer[] = []
    let keptUnits = 0
    let droppedUnits = 0
    for (let index = 0; index < starts.length; index += 1) {
      const start = starts[index]
      const end = index + 1 < starts.length ? starts[index + 1] : buffer.length
      const hasPrefix4 = buffer[start] === 0x00 && buffer[start + 1] === 0x00 &&
        buffer[start + 2] === 0x00 && buffer[start + 3] === 0x01
      const prefixLength = hasPrefix4 ? 4 : 3
      const payloadStart = start + prefixLength
      if (payloadStart >= end) continue
      const payload = buffer.subarray(payloadStart, end)
      if (payload.length < 2) {
        droppedUnits += 1
        continue
      }
      if ((payload[0] & 0x80) !== 0) {
        droppedUnits += 1
        continue
      }
      units.push(payload)
      keptUnits += 1
    }
    return units
  }

