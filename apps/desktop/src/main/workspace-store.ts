import { mkdir, readdir, readFile, writeFile, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { app, shell } from 'electron'

export interface WorkspaceFile {
  path: string
  name: string
  size: number
  updatedAt: number
}

function safeJoin(root: string, rel: string): string {
  const clean = rel.replace(/^[/\\]+/, '').replace(/\0/g, '')
  const full = resolve(root, clean)
  const rootResolved = resolve(root)
  if (full !== rootResolved && !full.startsWith(rootResolved + sep)) {
    throw new Error('Path escapes workspace')
  }
  return full
}

export class WorkspaceStore {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  static inUserData(sub = 'jackfruit-workspace'): WorkspaceStore {
    return new WorkspaceStore(join(app.getPath('userData'), sub))
  }

  async ensure(): Promise<void> {
    await mkdir(join(this.root, 'meetings'), { recursive: true })
    await mkdir(join(this.root, 'subagents'), { recursive: true })
    await mkdir(join(this.root, 'tasks'), { recursive: true })
  }

  async list(): Promise<WorkspaceFile[]> {
    await this.ensure()
    const out: WorkspaceFile[] = []
    const walk = async (dir: string): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true })
      for (const e of entries) {
        const full = join(dir, e.name)
        if (e.isDirectory()) await walk(full)
        else {
          const s = await stat(full)
          const rel = relative(this.root, full).replaceAll('\\', '/')
          out.push({ path: rel, name: e.name, size: s.size, updatedAt: s.mtimeMs })
        }
      }
    }
    await walk(this.root)
    return out.sort((a, b) => b.updatedAt - a.updatedAt)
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

  async writeBuffer(rel: string, data: Buffer): Promise<string> {
    await this.ensure()
    const full = safeJoin(this.root, rel)
    await mkdir(dirname(full), { recursive: true })
    await writeFile(full, data)
    return relative(this.root, full).replaceAll('\\', '/')
  }

  async mergeCsv(paths: string[], dest: string): Promise<string> {
    const rows: string[] = []
    let header = ''
    for (const p of paths) {
      try {
        const text = (await this.read(p)).replace(/^\uFEFF/, '')
        const lines = text.split(/\r?\n/).filter((l) => l.trim())
        if (!lines.length) continue
        if (!header) {
          header = lines[0]
          rows.push(header)
          rows.push(...lines.slice(1))
        } else {
          const start = lines[0] === header ? 1 : 0
          rows.push(...lines.slice(start))
        }
      } catch {
        /* missing */
      }
    }
    return this.write(dest, rows.join('\n') + (rows.length ? '\n' : ''))
  }

  async openExternal(rel: string): Promise<void> {
    const full = safeJoin(this.root, rel)
    await shell.openPath(full)
  }

  abs(rel: string): string {
    return safeJoin(this.root, rel)
  }
}
