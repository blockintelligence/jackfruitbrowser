export type { TabInfo, SnapshotNode, SnapshotResult, CdpDriver, ClickOptions, TypeOptions, ScrollDirection } from './types.js'
export { snapshot, formatSnapshot } from './snapshot.js'
export { click, hover, typeText, selectOption, scroll, waitForLoad } from './actions.js'
export { extractPageText, screenshotPngBase64 } from './extract.js'
export {
  isPaymentUrl,
  isDestructiveName,
  isFileInputRole,
  isOutboundName,
  isDeleteName,
  isPasswordField,
  isCheckpointUrl,
  isSocialHost,
  isAlwaysPromptAction
} from './destructive.js'
export { highlightNode, hideHighlight } from './highlight.js'
export { waitForIdle, waitForSelector, jitterDelay } from './wait.js'
