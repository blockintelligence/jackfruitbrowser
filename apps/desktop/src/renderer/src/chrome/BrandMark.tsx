import logoUrl from '../assets/jackfruit-logo.svg'

export function BrandMark({
  size = 48,
  className,
  title = 'Jackfruit Browser'
}: {
  size?: number
  className?: string
  title?: string
}) {
  return (
    <img
      src={logoUrl}
      width={size}
      height={size}
      alt={title}
      title={title}
      draggable={false}
      className={className ?? 'select-none'}
    />
  )
}
