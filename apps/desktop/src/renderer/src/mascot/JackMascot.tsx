import { useState } from 'react'
import type { JackMood } from '@jackfruit/companion-ui'
import { JackSvg } from './JackSvg'

export function JackMascot({
  mood,
  size = 36,
  onClick,
  title = 'Jack'
}: {
  mood: JackMood
  size?: number
  onClick?: () => void
  title?: string
}) {
  const [hover, setHover] = useState(false)
  const effective: JackMood = mood === 'sleep' ? 'sleep' : hover && mood === 'idle' ? 'listen' : mood
  const motion =
    effective === 'sleep'
      ? ''
      : effective === 'think'
        ? 'jack-mood-think'
        : effective === 'speak'
          ? 'jack-mood-speak'
          : 'jack-mood-idle'

  return (
    <button
      type="button"
      aria-label={title}
      title={title}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="grid place-items-center rounded-[18px] outline-none hover:bg-[var(--flesh)]/15"
      style={{ width: size + 8, height: Math.round(size * 1.28) + 8 }}
    >
      <span className={`grid place-items-center ${motion}`}>
        <JackSvg size={size} mood={effective} title={title} />
      </span>
    </button>
  )
}
