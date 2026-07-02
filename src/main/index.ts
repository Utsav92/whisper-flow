import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron'
import { join } from 'path'
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'fs'
import { createReadStream } from 'fs'
import { tmpdir } from 'os'
import OpenAI from 'openai'

// ── Config ────────────────────────────────────────────────────────────────────

const configFile = join(app.getPath('userData'), 'config.json')

function loadConfig(): Record<string, string> {
  try {
    if (existsSync(configFile)) return JSON.parse(readFileSync(configFile, 'utf-8'))
  } catch {}
  return {}
}

function saveConfig(data: Record<string, string>) {
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(configFile, JSON.stringify(data, null, 2))
}

// ── Window ────────────────────────────────────────────────────────────────────

let mainWindow: BrowserWindow | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 740,
    minWidth: 800,
    minHeight: 560,
    backgroundColor: '#0d0d0f',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(createWindow)
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })

// ── Whisper helpers ───────────────────────────────────────────────────────────

interface Segment { start: number; end: number; text: string }

interface SpeakerBlock {
  speaker: number
  text: string
  start: number
  end: number
}

function diarize(segments: Segment[]): SpeakerBlock[] {
  const GAP = 1.5
  const blocks: SpeakerBlock[] = []
  let currentSpeaker = 0
  let lastEnd = 0

  for (const seg of segments) {
    if (seg.start - lastEnd > GAP && blocks.length > 0) {
      currentSpeaker = (currentSpeaker + 1) % 4
    }
    const last = blocks[blocks.length - 1]
    if (last && last.speaker === currentSpeaker) {
      last.text += seg.text
      last.end = seg.end
    } else {
      blocks.push({ speaker: currentSpeaker, text: seg.text.trim(), start: seg.start, end: seg.end })
    }
    lastEnd = seg.end
  }
  return blocks
}

async function callWhisper(buffer: Buffer, apiKey: string, verboseJson = false) {
  const openai = new OpenAI({ apiKey })
  const tmpFile = join(tmpdir(), `wf-${Date.now()}.webm`)
  try {
    writeFileSync(tmpFile, buffer)
    const response = await openai.audio.transcriptions.create({
      file: createReadStream(tmpFile),
      model: 'whisper-1',
      response_format: verboseJson ? 'verbose_json' : 'json',
    } as Parameters<typeof openai.audio.transcriptions.create>[0])
    return response
  } finally {
    if (existsSync(tmpFile)) unlinkSync(tmpFile)
  }
}

// ── IPC handlers ──────────────────────────────────────────────────────────────

ipcMain.handle('get-api-key', () => loadConfig().apiKey ?? '')

ipcMain.handle('set-api-key', (_e, key: string) => {
  const cfg = loadConfig()
  cfg.apiKey = key
  saveConfig(cfg)
})

ipcMain.handle('transcribe-chunk', async (_e, arrayBuffer: ArrayBuffer) => {
  const cfg = loadConfig()
  if (!cfg.apiKey) throw new Error('No API key configured')

  const buffer = Buffer.from(arrayBuffer)
  const response = await callWhisper(buffer, cfg.apiKey, false)
  return { text: (response as { text: string }).text ?? '' }
})

ipcMain.handle('transcribe-file', async (_e, payload: { buffer: ArrayBuffer; name: string; type: string }) => {
  const cfg = loadConfig()
  if (!cfg.apiKey) throw new Error('No API key configured')

  const buffer = Buffer.from(payload.buffer)
  const ext = payload.name.split('.').pop() ?? 'webm'
  const tmpFile = join(tmpdir(), `wf-file-${Date.now()}.${ext}`)
  const openai = new OpenAI({ apiKey: cfg.apiKey })

  try {
    writeFileSync(tmpFile, buffer)
    const response = await openai.audio.transcriptions.create({
      file: createReadStream(tmpFile),
      model: 'whisper-1',
      response_format: 'verbose_json',
    } as Parameters<typeof openai.audio.transcriptions.create>[0])

    const segs = ((response as unknown as { segments?: Segment[] }).segments) ?? []
    const speakers = diarize(segs)
    return { text: (response as unknown as { text: string }).text, speakers }
  } finally {
    if (existsSync(tmpFile)) unlinkSync(tmpFile)
  }
})

ipcMain.handle('save-transcript', async (_e, payload: { text: string; format: 'txt' | 'srt' }) => {
  if (!mainWindow) return
  const ext = payload.format
  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: `transcript.${ext}`,
    filters: [
      payload.format === 'srt'
        ? { name: 'SRT Subtitle', extensions: ['srt'] }
        : { name: 'Text File', extensions: ['txt'] },
    ],
  })
  if (filePath) {
    writeFileSync(filePath, payload.text, 'utf-8')
    shell.showItemInFolder(filePath)
  }
})
