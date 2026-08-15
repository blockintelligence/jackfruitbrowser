import { randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app, safeStorage } from 'electron'
import { readJsonFile, writeJsonFile } from './json-file.js'

export interface PasswordEntry {
  id: string
  origin: string
  username: string
  createdAt: number
  updatedAt: number
}

interface DiskRow {
  id: string
  origin: string
  username: string
  secret: string
  createdAt: number
  updatedAt: number
}

interface Store {
  rows: DiskRow[]
}

export const LOGIN_CAPTURE = `(() => {
  const forms = [...document.querySelectorAll('form')];
  for (const f of forms) {
    const pass = f.querySelector('input[type=password]');
    if (!pass || !('value' in pass) || !pass.value) continue;
    const user = f.querySelector('input[type=email], input[type=text], input[name*=user i], input[name*=email i], input[autocomplete=username]');
    return { username: user && 'value' in user ? String(user.value || '') : '', password: String(pass.value) };
  }
  const pass = document.querySelector('input[type=password]');
  const user = document.querySelector('input[type=email], input[autocomplete=username]');
  return {
    username: user && 'value' in user ? String(user.value || '') : '',
    password: pass && 'value' in pass ? String(pass.value || '') : ''
  };
})()`

export const LOGIN_SCAN = `(() => {
  const forms = [...document.querySelectorAll('form')];
  for (const f of forms) {
    const pass = f.querySelector('input[type=password]');
    if (!pass) continue;
    const user = f.querySelector('input[type=email], input[type=text], input[name*=user i], input[name*=email i], input[autocomplete=username]');
    return {
      hasLogin: true,
      username: user && 'value' in user ? String(user.value || '') : '',
      hasPasswordValue: Boolean(pass && 'value' in pass && pass.value)
    };
  }
  const pass = document.querySelector('input[type=password]');
  return { hasLogin: Boolean(pass), username: '', hasPasswordValue: false };
})()`

export const loginFillScript = (username: string, password: string): string => {
  const u = JSON.stringify(username)
  const p = JSON.stringify(password)
  return `(() => {
    const forms = [...document.querySelectorAll('form')];
    const fill = (userEl, passEl) => {
      if (userEl) {
        userEl.focus();
        userEl.value = ${u};
        userEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (passEl) {
        passEl.focus();
        passEl.value = ${p};
        passEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    for (const f of forms) {
      const pass = f.querySelector('input[type=password]');
      if (!pass) continue;
      const user = f.querySelector('input[type=email], input[type=text], input[name*=user i], input[name*=email i], input[autocomplete=username]');
      fill(user, pass);
      return true;
    }
    fill(document.querySelector('input[type=email], input[autocomplete=username]'), document.querySelector('input[type=password]'));
    return true;
  })()`
}

function originOf(url: string): string {
  try {
    const u = new URL(url)
    return `${u.protocol}//${u.host}`
  } catch {
    return url
  }
}

export class PasswordStore {
  private file: string
  private store: Store = { rows: [] }
  private loaded = false

  constructor(userData: string) {
    this.file = join(userData, 'passwords.json')
  }

  static inUserData(): PasswordStore {
    return new PasswordStore(app.getPath('userData'))
  }

  get available(): boolean {
    return safeStorage.isEncryptionAvailable()
  }

  async load(): Promise<void> {
    if (this.loaded) return
    this.store = await readJsonFile<Store>(this.file, { rows: [] })
    if (!Array.isArray(this.store.rows)) this.store.rows = []
    this.loaded = true
  }

  private async persist(): Promise<void> {
    await writeJsonFile(this.file, this.store)
  }

  private encrypt(plain: string): string {
    if (!this.available) throw new Error('OS keychain encryption is not available')
    return safeStorage.encryptString(plain).toString('base64')
  }

  private decrypt(secret: string): string {
    return safeStorage.decryptString(Buffer.from(secret, 'base64'))
  }

  async list(): Promise<PasswordEntry[]> {
    await this.load()
    return this.store.rows.map(({ secret: _s, ...rest }) => rest)
  }

  async findForUrl(url: string): Promise<Array<PasswordEntry & { password: string }>> {
    await this.load()
    const origin = originOf(url)
    return this.store.rows
      .filter((r) => r.origin === origin)
      .map((r) => ({
        id: r.id,
        origin: r.origin,
        username: r.username,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        password: this.decrypt(r.secret)
      }))
  }

  async save(input: { url: string; username: string; password: string }): Promise<PasswordEntry> {
    await this.load()
    const origin = originOf(input.url)
    const existing = this.store.rows.find((r) => r.origin === origin && r.username === input.username)
    const now = Date.now()
    if (existing) {
      existing.secret = this.encrypt(input.password)
      existing.updatedAt = now
      await this.persist()
      return { id: existing.id, origin, username: existing.username, createdAt: existing.createdAt, updatedAt: now }
    }
    const row: DiskRow = {
      id: randomUUID(),
      origin,
      username: input.username,
      secret: this.encrypt(input.password),
      createdAt: now,
      updatedAt: now
    }
    this.store.rows.push(row)
    await this.persist()
    return { id: row.id, origin, username: row.username, createdAt: now, updatedAt: now }
  }

  async remove(id: string): Promise<void> {
    await this.load()
    this.store.rows = this.store.rows.filter((r) => r.id !== id)
    await this.persist()
  }

  async reveal(id: string): Promise<string> {
    await this.load()
    const row = this.store.rows.find((r) => r.id === id)
    if (!row) throw new Error('Not found')
    return this.decrypt(row.secret)
  }

  generate(length = 20): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*'
    const bytes = randomBytes(length)
    let out = ''
    for (let i = 0; i < length; i++) out += chars[bytes[i] % chars.length]
    return out
  }

  async importCsv(text: string): Promise<number> {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
    if (lines.length < 2) return 0
    const header = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase())
    const urlI = header.findIndex((h) => h === 'url' || h === 'login_uri' || h === 'origin' || h === 'website')
    const userI = header.findIndex((h) => h === 'username' || h === 'login_username' || h === 'user')
    const passI = header.findIndex((h) => h === 'password' || h === 'login_password')
    if (urlI < 0 || passI < 0) throw new Error('CSV needs url and password columns')
    let n = 0
    for (const line of lines.slice(1)) {
      const cols = splitCsvLine(line)
      const url = cols[urlI]?.trim()
      const password = cols[passI] || ''
      if (!url || !password) continue
      await this.save({ url, username: userI >= 0 ? cols[userI] || '' : '', password })
      n++
    }
    return n
  }
}

function splitCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"'
          i++
        } else q = false
      } else cur += c
    } else if (c === '"') q = true
    else if (c === ',') {
      out.push(cur)
      cur = ''
    } else cur += c
  }
  out.push(cur)
  return out
}
