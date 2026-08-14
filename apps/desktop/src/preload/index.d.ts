import type { JackfruitApi } from './index'

declare global {
  interface Window {
    jackfruit: JackfruitApi
  }
}

export {}
