import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function readJsonFile<T>(file: string, fallback: T): Promise<T> {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as T
    return raw ?? fallback
  } catch {
    return fallback
  }
}

export async function writeJsonFile(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(value, null, 2), 'utf8')
}
