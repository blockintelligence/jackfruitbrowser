import type { WorkspaceStore } from './workspace-store.js'

export async function writeMeetingNote(
  workspace: WorkspaceStore,
  input: { title?: string; transcript: string; startedAt: number; endedAt?: number; audioPath?: string }
): Promise<string> {
  const ended = input.endedAt || Date.now()
  const d = new Date(input.startedAt)
  const stamp = d.toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const title = (input.title || 'Meeting').trim()
  const rel = `meetings/${stamp}-${slug(title)}.md`
  const audioLine = input.audioPath
    ? `- Audio: \`${input.audioPath}\` (mic only; no system audio)`
    : '- Source: local mic (no meeting bot)'
  const body = `# ${title}

- Started: ${new Date(input.startedAt).toLocaleString()}
- Ended: ${new Date(ended).toLocaleString()}
${audioLine}

## Transcript

${input.transcript.trim() || '_No transcript captured. Audio was not transcribed on this device._'}
`
  return workspace.write(rel, body)
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'notes'
  )
}
