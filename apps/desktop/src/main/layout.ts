export interface Rectangle {
  x: number
  y: number
  width: number
  height: number
}

export const CHROME_HEIGHT = 92
export const COMPANION_WIDTH_DEFAULT = 380
export const COMPANION_WIDTH_MIN = 300
export const COMPANION_WIDTH_MAX = 560

export class Layout {
  companionOpen = false
  companionWidth = COMPANION_WIDTH_DEFAULT

  constructor(
    private getSize: () => { width: number; height: number },
    private apply: (chrome: Rectangle, page: Rectangle, sidebar: number) => void
  ) {}

  toggle(): boolean {
    this.companionOpen = !this.companionOpen
    this.relayout()
    return this.companionOpen
  }

  setOpen(open: boolean): void {
    this.companionOpen = open
    this.relayout()
  }

  setCompanionWidth(width: number): number {
    const { width: winW } = this.getSize()
    const maxForWindow = Math.max(COMPANION_WIDTH_MIN, Math.min(COMPANION_WIDTH_MAX, winW - 420))
    this.companionWidth = Math.round(Math.min(maxForWindow, Math.max(COMPANION_WIDTH_MIN, width)))
    this.relayout()
    return this.companionWidth
  }

  relayout(): void {
    const { width, height } = this.getSize()
    const maxForWindow = Math.max(COMPANION_WIDTH_MIN, Math.min(COMPANION_WIDTH_MAX, width - 420))
    if (this.companionWidth > maxForWindow) this.companionWidth = maxForWindow
    const side = this.companionOpen ? this.companionWidth : 0
    const chrome: Rectangle = { x: 0, y: 0, width, height }
    const page: Rectangle = {
      x: 0,
      y: CHROME_HEIGHT,
      width: Math.max(200, width - side),
      height: Math.max(0, height - CHROME_HEIGHT)
    }
    this.apply(chrome, page, side)
  }
}
