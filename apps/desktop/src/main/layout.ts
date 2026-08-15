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
export const COMPANION_WIDTH_MAX_DRIVING = 720
export const GLOW_INSET = 6
export const HUD_CHIP_WIDTH = 340
export const HUD_CHIP_HEIGHT = 56
export const HUD_CARD_HEIGHT = 214
export const HUD_MARGIN = 12

export class Layout {
  companionOpen = false
  companionWidth = COMPANION_WIDTH_DEFAULT
  agentDriving = false
  chromeOverlay = false
  hudExpanded = false

  constructor(
    private getSize: () => { width: number; height: number },
    private apply: (chrome: Rectangle, page: Rectangle, hud: Rectangle, sidebar: number) => void
  ) {}

  maxCompanion(): number {
    return this.agentDriving ? COMPANION_WIDTH_MAX_DRIVING : COMPANION_WIDTH_MAX
  }

  toggle(): boolean {
    this.companionOpen = !this.companionOpen
    this.relayout()
    return this.companionOpen
  }

  setOpen(open: boolean): void {
    this.companionOpen = open
    this.relayout()
  }

  setAgentDriving(driving: boolean): void {
    this.agentDriving = driving
    if (driving) {
      this.companionOpen = true
      this.companionWidth = Math.max(this.companionWidth, 480)
    } else {
      this.hudExpanded = false
    }
    this.relayout()
  }

  setHudExpanded(open: boolean): boolean {
    const next = Boolean(open)
    if (this.hudExpanded === next) return this.hudExpanded
    this.hudExpanded = next
    this.relayout()
    return this.hudExpanded
  }

  setChromeOverlay(open: boolean): boolean {
    const next = Boolean(open)
    if (this.chromeOverlay === next) return this.chromeOverlay
    this.chromeOverlay = next
    this.relayout()
    return this.chromeOverlay
  }

  setCompanionWidth(width: number): number {
    const { width: winW } = this.getSize()
    const maxW = this.maxCompanion()
    const maxForWindow = Math.max(COMPANION_WIDTH_MIN, Math.min(maxW, winW - 420))
    this.companionWidth = Math.round(Math.min(maxForWindow, Math.max(COMPANION_WIDTH_MIN, width)))
    this.relayout()
    return this.companionWidth
  }

  relayout(): void {
    const { width, height } = this.getSize()
    const maxW = this.maxCompanion()
    const maxForWindow = Math.max(COMPANION_WIDTH_MIN, Math.min(maxW, width - 420))
    if (this.companionWidth > maxForWindow) this.companionWidth = maxForWindow
    const side = this.companionOpen ? this.companionWidth : 0
    const chrome: Rectangle = { x: 0, y: 0, width, height }
    const inset = this.agentDriving ? GLOW_INSET : 0
    const pageW = Math.max(200, width - side - inset * 2)
    const pageH = Math.max(0, height - CHROME_HEIGHT - inset * 2)
    const page: Rectangle = {
      x: inset,
      y: CHROME_HEIGHT + inset,
      width: pageW,
      height: pageH
    }
    const hudH = this.hudExpanded ? HUD_CARD_HEIGHT : HUD_CHIP_HEIGHT
    const hud: Rectangle =
      this.agentDriving && pageH > 40
        ? {
            x: page.x + HUD_MARGIN,
            y: page.y + page.height - hudH - HUD_MARGIN,
            width: HUD_CHIP_WIDTH,
            height: hudH
          }
        : { x: 0, y: 0, width: 0, height: 0 }
    this.apply(chrome, page, hud, side)
  }
}
