import { useId, useMemo } from 'react'
import type { JackMood } from '@jackfruit/companion-ui'

const CX = 50
const CY = 76
const RX = 29
const RY = 41

function hexPoints(cx: number, cy: number, r: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 6
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`
  }).join(' ')
}

function inOval(x: number, y: number, rx: number, ry: number): boolean {
  const dx = (x - CX) / rx
  const dy = (y - CY) / ry
  return dx * dx + dy * dy <= 1
}

function inFace(x: number, y: number): boolean {
  const dx = (x - 50) / 13
  const dy = (y - 80) / 11
  return dx * dx + dy * dy <= 1
}

function spikyOval(count: number, jut: number): string {
  const parts: string[] = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2
    const aMid = ((i + 0.5) / count) * Math.PI * 2 - Math.PI / 2
    const x = CX + RX * Math.cos(a)
    const y = CY + RY * Math.sin(a)
    const tx = CX + (RX + jut) * Math.cos(aMid)
    const ty = CY + (RY + jut) * Math.sin(aMid)
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`)
    parts.push(`L ${tx.toFixed(2)} ${ty.toFixed(2)}`)
  }
  parts.push('Z')
  return parts.join(' ')
}

function spikeGrid(): Array<{ x: number; y: number; r: number; dark: boolean }> {
  const spikes: Array<{ x: number; y: number; r: number; dark: boolean }> = []
  const r = 4.05
  const w = r * Math.sqrt(3)
  const h = r * 1.55
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 12; col++) {
      const x = 16 + col * w + (row % 2 ? w / 2 : 0)
      const y = 38 + row * h
      if (!inOval(x, y, RX - 2.2, RY - 2.2) || inFace(x, y)) continue
      spikes.push({ x, y, r: 3.55, dark: x + y > 138 })
    }
  }
  return spikes
}

export function JackSvg({
  size = 36,
  mood = 'idle',
  title = 'Jack'
}: {
  size?: number
  mood?: JackMood
  title?: string
}) {
  const uid = useId().replace(/:/g, '')
  const fill = `jackFlesh-${uid}`
  const clip = `jackBody-${uid}`
  const asleep = mood === 'sleep'
  const ask = mood === 'ask'
  const think = mood === 'think'
  const speak = mood === 'speak'
  const listen = mood === 'listen'
  const eyeR = ask ? 3.4 : 2.6
  const mouth = speak
    ? 'M 43 86 Q 50 94 57 86'
    : asleep
      ? 'M 44 87 Q 50 89 56 87'
      : 'M 44 87 Q 50 91 56 87'
  const pose = listen ? 'translate(0 -1) rotate(-5 50 64)' : think ? 'translate(0 1) rotate(4 50 64)' : undefined
  const height = Math.round(size * 1.28)
  const body = useMemo(() => spikyOval(22, 5.2), [])
  const spikes = useMemo(() => spikeGrid(), [])

  return (
    <svg width={size} height={height} viewBox="0 0 100 128" aria-label={title} role="img">
      <defs>
        <radialGradient id={fill} cx="38%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#e7f47c" />
          <stop offset="45%" stopColor="#c8e04a" />
          <stop offset="100%" stopColor="#7fa428" />
        </radialGradient>
        <clipPath id={clip}>
          <path d={body} />
        </clipPath>
      </defs>
      <g transform={pose}>
        <path d="M48.5 28 L51.5 28 L52.5 16 Q50 12 47.5 16 Z" fill="#5c4020" />
        <path d="M50 14 C62 10 70 22 58 34 C54 28 52 24 50 20 C48 24 46 28 42 34 C30 22 38 10 50 14 Z" fill="#2f5418" />
        <path d="M50 16 C40 8 28 16 34 30 C40 26 46 28 50 34 C48 24 46 18 50 16 Z" fill="#3f6b24" />
        <path d="M50 16 C60 8 72 16 66 30 C60 26 54 28 50 34 C52 24 54 18 50 16 Z" fill="#4a7d2c" />
        <path d={body} fill={`url(#${fill})`} stroke="#6a8a22" strokeWidth="1.1" strokeLinejoin="round" />
        <g clipPath={`url(#${clip})`}>
          {spikes.map((s, i) => (
            <polygon
              key={i}
              points={hexPoints(s.x, s.y, s.r)}
              fill={s.dark ? '#9cbc32' : '#d4ea5e'}
              stroke="#6f8f22"
              strokeWidth="0.55"
            />
          ))}
          <ellipse cx="50" cy="80" rx="14" ry="12" fill="#d7ee6a" opacity="0.92" />
        </g>
        {asleep ? (
          <>
            <path d="M40 78 Q44 76 48 78" fill="none" stroke="#1a1612" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M52 78 Q56 76 60 78" fill="none" stroke="#1a1612" strokeWidth="2.2" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="44" cy="78" r={eyeR} fill="#1a1612" />
            <circle cx="56" cy="78" r={eyeR} fill="#1a1612" />
            <circle cx="43.1" cy="77.1" r="0.85" fill="#f6f1e4" />
            <circle cx="55.1" cy="77.1" r="0.85" fill="#f6f1e4" />
          </>
        )}
        <path d={mouth} fill="none" stroke="#1a1612" strokeWidth="2.15" strokeLinecap="round" />
        {ask ? (
          <>
            <circle cx="78" cy="42" r="6" fill="#c8e04a" stroke="#1a1612" strokeWidth="1.5" />
            <text x="78" y="46" textAnchor="middle" fontSize="8" fontWeight="700" fill="#1a1612">
              ?
            </text>
          </>
        ) : null}
      </g>
    </svg>
  )
}
