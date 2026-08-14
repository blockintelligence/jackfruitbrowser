#!/usr/bin/env node
delete process.env.ELECTRON_RUN_AS_NODE

const { spawn } = require('node:child_process')
const { existsSync } = require('node:fs')
const { join } = require('node:path')

let [cmd, ...args] = process.argv.slice(2)
if (!cmd) {
  console.error('usage: launch.cjs <command> [...args]')
  process.exit(1)
}

const binDirs = [
  join(__dirname, '..', 'node_modules', '.bin'),
  join(__dirname, '..', '..', '..', 'node_modules', '.bin')
]
const ext = process.platform === 'win32' ? '.cmd' : ''
for (const dir of binDirs) {
  const candidate = join(dir, cmd + ext)
  if (existsSync(candidate)) {
    cmd = candidate
    break
  }
}

const child = spawn(cmd, args, {
  stdio: 'inherit',
  env: process.env,
  shell: process.platform === 'win32'
})
child.on('error', (err) => {
  console.error(err)
  process.exit(1)
})
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 0)
})
