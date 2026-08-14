export interface Rectangle {
  x: number
  y: number
  width: number
  height: number
}

export const CHROME_HEIGHT = 92
export const COMPANION_WIDTH = 360

export class Layout {
  companionOpen = false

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

  relayout(): void {
    const { width, height } = this.getSize()
    const side = this.companionOpen ? COMPANION_WIDTH : 0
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
