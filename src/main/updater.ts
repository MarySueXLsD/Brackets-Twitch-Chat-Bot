// New versions come from the project's GitHub releases. The app asks GitHub for the latest release,
// and when it is newer, downloads the installer, checks it against the release's SHA256SUMS.txt,
// runs it silently and quits; the installer puts the new version in place and starts it again.
// Settings, the sign-in and the router's database live apart from the program and are kept.
import { app } from 'electron'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { REPO } from '@shared/defaults'
import type { UpdateStatus } from '@shared/types'
import { newer } from '@core/version'

const API = `https://api.github.com/repos/${REPO}/releases/latest`
/** Downloads are only taken from the project's own release files. */
const ALLOWED = `https://github.com/${REPO}/releases/download/`
const INSTALLER = /^Brackets-Setup-\d+\.\d+\.\d+\.exe$/
/**
 * BRACKETS_UPDATE_TEST=0.1.0: for trying the update itself. The app takes itself for that version,
 * downloads and checks the newer installer, and stops short of running it.
 */
const TEST = /^\d+\.\d+\.\d+$/.test(process.env.BRACKETS_UPDATE_TEST ?? '') ? String(process.env.BRACKETS_UPDATE_TEST) : ''

export class Updater extends EventEmitter {
  private status: UpdateStatus
  private asset: { url: string; name: string; size: number } | null = null
  private sums = ''
  private timer: NodeJS.Timeout | null = null
  private quit: () => void

  constructor(quit: () => void) {
    super()
    this.quit = quit
    this.status = { state: 'idle', current: TEST || app.getVersion(), canInstall: Boolean(TEST) || (app.isPackaged && process.platform === 'win32') }
  }

  get(): UpdateStatus {
    return this.status
  }

  private set(next: Partial<UpdateStatus>): void {
    this.status = { ...this.status, ...next }
    if (this.status.state !== 'error') delete this.status.error
    this.emit('status', this.status)
  }

  /** Look now, then every six hours. */
  schedule(enabled: () => boolean): void {
    if (this.timer) clearInterval(this.timer)
    const look = (): void => {
      if (enabled() && this.status.state !== 'downloading' && this.status.state !== 'installing') void this.check()
    }
    setTimeout(look, 15000)
    this.timer = setInterval(look, 6 * 3600_000)
  }

  async check(): Promise<UpdateStatus> {
    if (this.status.state === 'downloading' || this.status.state === 'installing') return this.status
    this.set({ state: 'checking' })
    try {
      const res = await fetch(API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Brackets-update-check' }, signal: AbortSignal.timeout(15000) })
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
      const r = (await res.json()) as { tag_name?: string; html_url?: string; body?: string; draft?: boolean; prerelease?: boolean; assets?: { name: string; browser_download_url: string; size: number }[] }
      const latest = String(r.tag_name ?? '').replace(/^v/i, '')
      if (!latest || r.draft || r.prerelease) throw new Error('No release found')
      const exe = (r.assets ?? []).find((a) => INSTALLER.test(a.name) && a.browser_download_url.startsWith(ALLOWED))
      const sums = (r.assets ?? []).find((a) => a.name === 'SHA256SUMS.txt' && a.browser_download_url.startsWith(ALLOWED))
      this.asset = exe ? { url: exe.browser_download_url, name: exe.name, size: exe.size } : null
      this.sums = sums?.browser_download_url ?? ''
      const page = String(r.html_url ?? `https://github.com/${REPO}/releases/latest`)
      if (!newer(latest, this.status.current)) this.set({ state: 'none', latest, page, checkedAt: Date.now() })
      else this.set({ state: 'available', latest, page, notes: String(r.body ?? '').slice(0, 4000), checkedAt: Date.now(), size: exe?.size ?? 0 })
    } catch (err) {
      this.set({ state: 'error', error: String((err as Error)?.message ?? err), checkedAt: Date.now() })
    }
    return this.status
  }

  /** Download, check, run the installer and quit. */
  async install(): Promise<UpdateStatus> {
    if (this.status.state !== 'available' || !this.status.canInstall) return this.status
    if (!this.asset || !this.sums) {
      this.set({ state: 'error', error: 'The release has no installer or no checksum file' })
      return this.status
    }
    const dir = path.join(app.getPath('temp'), 'brackets-update')
    const file = path.join(dir, this.asset.name)
    try {
      await mkdir(dir, { recursive: true })
      this.set({ state: 'downloading', progress: 0 })
      const sumsRes = await fetch(this.sums, { signal: AbortSignal.timeout(30000) })
      if (!sumsRes.ok) throw new Error(`Checksum file: ${sumsRes.status}`)
      const line = (await sumsRes.text()).split(/\r?\n/).find((l) => l.trim().endsWith(this.asset!.name))
      const expected = line?.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
      if (!/^[0-9a-f]{64}$/.test(expected)) throw new Error('The checksum file does not list the installer')

      const res = await fetch(this.asset.url, { signal: AbortSignal.timeout(15 * 60_000) })
      if (!res.ok || !res.body) throw new Error(`Download: ${res.status}`)
      const total = Number(res.headers.get('content-length')) || this.asset.size || 0
      const hash = createHash('sha256')
      const out = createWriteStream(file)
      let got = 0
      let shown = 0
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        hash.update(value)
        got += value.length
        if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()))
        if (total && got - shown > total / 100) {
          shown = got
          this.set({ progress: got / total })
        }
      }
      await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))
      if (hash.digest('hex') !== expected) {
        await rm(file, { force: true })
        throw new Error('The download does not match its checksum; nothing was installed')
      }
      // Read back once more: a file changed on disk between the download and the start is not run.
      const again = createHash('sha256').update(await readFile(file)).digest('hex')
      if (again !== expected) throw new Error('The installer changed after it was downloaded')

      if (TEST) {
        this.set({ state: 'error', error: `test run: ${file} downloaded and matches its checksum; not installed` })
        return this.status
      }
      this.set({ state: 'installing', progress: 1 })
      // Silent install over the current one, then start the new version.
      spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref()
      setTimeout(() => this.quit(), 800)
    } catch (err) {
      this.set({ state: 'error', error: String((err as Error)?.message ?? err) })
    }
    return this.status
  }
}
