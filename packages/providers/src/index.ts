import { CursorAcpProvider } from './cursor-acp.js'
import { OpenAiCompatibleProvider } from './openai-compatible.js'
import type { BrainFactoryContext, BrainProvider, BrainSettings } from './types.js'

export function createBrain(settings: BrainSettings, ctx: BrainFactoryContext): BrainProvider {
  if (settings.kind === 'openai-compatible') {
    return new OpenAiCompatibleProvider(settings, ctx)
  }
  return new CursorAcpProvider(settings, ctx)
}

export type {
  BrainProvider,
  BrainSettings,
  BrainPrompt,
  BrainAttachment,
  BrainFactoryContext
} from './types.js'
export { CursorAcpProvider } from './cursor-acp.js'
export { OpenAiCompatibleProvider } from './openai-compatible.js'
