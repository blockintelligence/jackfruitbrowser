import { mkdir, readdir, readFile, writeFile, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { app } from 'electron'

const STARTER: Record<string, string> = {
  'USER.md': `# User\n\n- Name:\n- Timezone:\n- How I like Jack to work:\n`,
  'icp.md': `# Ideal customer profile\n\n- Who we sell to:\n- Pain:\n- Proof / notes from last session:\n`,
  'people/.gitkeep': '',
  'projects/.gitkeep': ''
}

function safeJoin(root: string, rel: string): string {
  const clean = rel.replace(/^[/\\]+/, '').replace(/\0/g, '')
  const full = resolve(root, clean)
  const rootResolved = resolve(root)
  if (full !== rootResolved && !full.startsWith(rootResolved + sep)) {
    throw new Error('Path escapes memory dir')
  }
  return full
}

export class DurableMemory {
  constructor(public readonly root: string) {}

  static forCompanion(companionId = 'jack'): DurableMemory {
    const base = join(app.getPath('userData'), 'jackfruit-memory')
    return new DurableMemory(companionId === 'jack' ? base : join(base, 'companions', companionId))
  }

  async ensure(): Promise<void> {
    await mkdir(this.root, { recursive: true })
    for (const [rel, body] of Object.entries(STARTER)) {
      const full = join(this.root, rel)
      try {
        await stat(full)
      } catch {
        await mkdir(dirname(full), { recursive: true })
        await writeFile(full, body, 'utf8')
      }
    }
  }

  async index(maxChars = 1800): Promise<string> {
    await this.ensure()
    const bits: string[] = []
    const add = async (rel: string, cap: number): Promise<void> => {
      try {
        const text = (await readFile(join(this.root, rel), 'utf8')).trim()
        if (text) bits.push(`## ${rel}\n${text.slice(0, cap)}`)
      } catch {
        /* missing */
      }
    }
    await add('USER.md', 500)
    await add('icp.md', 600)
    const extras = ['people', 'projects']
    for (const dir of extras) {
      try {
        const files = (await readdir(join(this.root, dir))).filter((f) => f.endsWith('.md')).slice(0, 6)
        for (const f of files) await add(`${dir}/${f}`, 220)
      } catch {
        /* empty */
      }
    }
    const joined = bits.join('\n\n').slice(0, maxChars)
    return joined || '(empty memory)'
  }

  async read(rel: string): Promise<string> {
    await this.ensure()
    return readFile(safeJoin(this.root, rel), 'utf8')
  }

  async write(rel: string, content: string): Promise<string> {
    await this.ensure()
    const full = safeJoin(this.root, rel)
    await mkdir(dirname(full), { recursive: true })
    await writeFile(full, content, 'utf8')
    return relative(this.root, full).replaceAll('\\', '/')
  }

  async search(query: string): Promise<string> {
    await this.ensure()
    const q = query.trim().toLowerCase()
    if (!q) return await this.index()
    const hits: string[] = []
    const walk = async (dir: string): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true })
      for (const e of entries) {
        const full = join(dir, e.name)
        if (e.isDirectory()) await walk(full)
        else if (e.name.endsWith('.md')) {
          const text = await readFile(full, 'utf8')
          if (text.toLowerCase().includes(q)) {
            const rel = relative(this.root, full).replaceAll('\\', '/')
            const idx = text.toLowerCase().indexOf(q)
            const snippet = text.slice(Math.max(0, idx - 80), idx + 160).replaceAll('\n', ' ')
            hits.push(`- ${rel}: …${snippet}…`)
          }
        }
      }
    }
    await walk(this.root)
    return hits.length ? hits.slice(0, 20).join('\n') : 'No memory matches.'
  }

  async list(): Promise<string[]> {
    await this.ensure()
    const out: string[] = []
    const walk = async (dir: string): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true })
      for (const e of entries) {
        const full = join(dir, e.name)
        if (e.isDirectory()) await walk(full)
        else out.push(relative(this.root, full).replaceAll('\\', '/'))
      }
    }
    await walk(this.root)
    return out.filter((p) => p.endsWith('.md'))
  }
}
