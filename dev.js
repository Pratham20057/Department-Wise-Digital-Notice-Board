import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const children = []
let stopping = false

function stop() {
  if (stopping) return
  stopping = true
  for (const child of children) if (!child.killed) child.kill()
}

function startBackend(command, args, retry = false) {
  const child = spawn(command, args, { cwd: process.cwd(), stdio: 'inherit' })
  children.push(child)
  child.on('error', error => {
    if (error.code === 'ENOENT' && !retry && process.platform === 'win32') {
      startBackend('py', ['-3', 'server.py'], true)
    } else {
      console.error(`Could not start the database server: ${error.message}`)
    }
  })
  child.on('exit', code => {
    if (!stopping && code && code !== 0) console.error(`Database server stopped with exit code ${code}.`)
  })
}

console.log('Starting the SQLite API and website. Keep this terminal open.')
startBackend('python', ['server.py'])
const vite = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js')], { cwd: process.cwd(), stdio: 'inherit' })
children.push(vite)
vite.on('error', error => console.error(`Could not start the website: ${error.message}`))
vite.on('exit', code => { if (!stopping) stop(); process.exitCode = code ?? 0 })
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
