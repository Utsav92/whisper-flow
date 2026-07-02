import { useState, useRef, useEffect, useCallback } from 'react'
import type { SpeakerBlock } from '../../preload/index.d'

// ── Types ─────────────────────────────────────────────────────────────────────

interface Segment {
  id: string
  speaker: number
  text: string
  startTime: number
  endTime: number
  live?: boolean
}

// ── Constants ─────────────────────────────────────────────────────────────────

const SPEAKER_COLORS = ['#0a84ff', '#ff9f0a', '#30d158', '#bf5af2']
const SPEAKER_BG     = ['#0a84ff22', '#ff9f0a22', '#30d15822', '#bf5af222']
const CHUNK_MS       = 8_000

function fmt(secs: number) {
  const m = Math.floor(secs / 60).toString().padStart(2, '0')
  const s = Math.floor(secs % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

function toSrt(segments: Segment[]): string {
  return segments
    .map((seg, i) => {
      const ts = (s: number) => {
        const h = Math.floor(s / 3600).toString().padStart(2, '0')
        const m = Math.floor((s % 3600) / 60).toString().padStart(2, '0')
        const sc = Math.floor(s % 60).toString().padStart(2, '0')
        const ms = Math.round((s % 1) * 1000).toString().padStart(3, '0')
        return `${h}:${m}:${sc},${ms}`
      }
      return `${i + 1}\n${ts(seg.startTime)} --> ${ts(seg.endTime)}\nSpeaker ${seg.speaker + 1}: ${seg.text.trim()}\n`
    })
    .join('\n')
}

function toTxt(segments: Segment[]): string {
  return segments
    .map(seg => `[${fmt(seg.startTime)}] Speaker ${seg.speaker + 1}: ${seg.text.trim()}`)
    .join('\n\n')
}

// ── Settings modal ────────────────────────────────────────────────────────────

function SettingsModal({ onClose }: { onClose: () => void }) {
  const [key, setKey] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    window.api.getApiKey().then(k => setKey(k))
  }, [])

  async function save() {
    await window.api.setApiKey(key.trim())
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-surface border border-border rounded-2xl p-6 w-[480px] shadow-2xl" onClick={e => e.stopPropagation()}>
        <h2 className="text-text-primary font-semibold text-lg mb-1">Settings</h2>
        <p className="text-text-muted text-sm mb-5">Your API key is stored locally and never sent anywhere except OpenAI.</p>

        <label className="block text-text-secondary text-xs font-medium uppercase tracking-wider mb-2">
          OpenAI API Key
        </label>
        <input
          type="password"
          value={key}
          onChange={e => setKey(e.target.value)}
          placeholder="sk-proj-..."
          className="w-full bg-elevated border border-border rounded-xl px-4 py-3 text-text-primary text-sm outline-none focus:border-accent transition-colors font-mono"
        />
        <p className="text-text-muted text-xs mt-2 mb-5">
          Used for <code className="text-accent">whisper-1</code> transcription. Get one at platform.openai.com
        </p>

        <div className="flex gap-3 justify-end">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm text-text-secondary hover:text-text-primary transition-colors">
            Cancel
          </button>
          <button onClick={save} className={`px-5 py-2 rounded-xl text-sm font-medium transition-all ${saved ? 'bg-success text-black' : 'bg-accent text-white hover:bg-blue-500'}`}>
            {saved ? 'Saved ✓' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Waveform canvas ───────────────────────────────────────────────────────────

function Waveform({ analyser, active }: { analyser: AnalyserNode | null; active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rafRef    = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const W = canvas.width
    const H = canvas.height

    function draw() {
      ctx.clearRect(0, 0, W, H)

      if (!analyser || !active) {
        // Flat idle line
        ctx.strokeStyle = '#38383a'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(0, H / 2)
        ctx.lineTo(W, H / 2)
        ctx.stroke()
        return
      }

      const data = new Uint8Array(analyser.frequencyBinCount)
      analyser.getByteTimeDomainData(data)

      ctx.strokeStyle = '#ff3b30'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      const step = W / data.length
      data.forEach((v, i) => {
        const x = i * step
        const y = (v / 128 - 1) * (H / 2) + H / 2
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
      })
      ctx.stroke()

      rafRef.current = requestAnimationFrame(draw)
    }

    draw()
    if (active) rafRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafRef.current)
  }, [analyser, active])

  return <canvas ref={canvasRef} width={180} height={40} className="w-full" />
}

// ── Transcript segment row ────────────────────────────────────────────────────

function SegmentRow({ seg }: { seg: Segment }) {
  return (
    <div className="group mb-4 animate-in">
      <div className="flex items-center gap-2 mb-1">
        <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: SPEAKER_COLORS[seg.speaker] }} />
        <span className="text-xs font-semibold" style={{ color: SPEAKER_COLORS[seg.speaker] }}>
          Speaker {seg.speaker + 1}
        </span>
        <span className="text-text-muted text-xs">{fmt(seg.startTime)}</span>
        {seg.live && (
          <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-record/20 text-record animate-pulse">
            LIVE
          </span>
        )}
      </div>
      <div
        className="rounded-xl px-4 py-3 text-text-primary text-sm leading-relaxed"
        style={{ background: SPEAKER_BG[seg.speaker] }}
      >
        {seg.text}
      </div>
    </div>
  )
}

// ── Main App ──────────────────────────────────────────────────────────────────

export default function App() {
  const [segments, setSegments]           = useState<Segment[]>([])
  const [isRecording, setIsRecording]     = useState(false)
  const [isProcessing, setIsProcessing]   = useState(false)
  const [statusMsg, setStatusMsg]         = useState('')
  const [recTime, setRecTime]             = useState(0)
  const [isDragging, setIsDragging]       = useState(false)
  const [showSettings, setShowSettings]   = useState(false)
  const [apiError, setApiError]           = useState('')

  const mediaRecRef  = useRef<MediaRecorder | null>(null)
  const chunksRef    = useRef<Blob[]>([])
  const analyserRef  = useRef<AnalyserNode | null>(null)
  const audioCtxRef  = useRef<AudioContext | null>(null)
  const intervalRef  = useRef<ReturnType<typeof setInterval>>()
  const timerRef     = useRef<ReturnType<typeof setInterval>>()
  const recStartRef  = useRef(0)
  const transcriptRef = useRef<HTMLDivElement>(null)

  // Auto-scroll transcript
  useEffect(() => {
    const el = transcriptRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [segments])

  // Check for API key on load
  useEffect(() => {
    window.api.getApiKey().then(k => {
      if (!k) setShowSettings(true)
    })
  }, [])

  const sendChunk = useCallback(async (startSec: number) => {
    if (chunksRef.current.length === 0) return
    const blob = new Blob(chunksRef.current, { type: 'audio/webm;codecs=opus' })
    chunksRef.current = []

    setIsProcessing(true)
    setStatusMsg('Transcribing…')
    try {
      const buf = await blob.arrayBuffer()
      const result = await window.api.transcribeChunk(buf)
      if (result.text.trim()) {
        setSegments(prev => [
          ...prev.filter(s => !s.live),
          {
            id: `live-${Date.now()}`,
            speaker: 0,
            text: result.text.trim(),
            startTime: startSec,
            endTime: startSec + CHUNK_MS / 1000,
            live: true,
          },
        ])
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setApiError(msg)
    } finally {
      setIsProcessing(false)
      setStatusMsg('')
    }
  }, [])

  async function startRecording() {
    setApiError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })

      // Audio analyser for waveform
      const ctx = new AudioContext()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser)
      audioCtxRef.current = ctx
      analyserRef.current = analyser

      const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
      chunksRef.current = []

      rec.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data) }
      rec.start(250)
      mediaRecRef.current = rec

      recStartRef.current = Date.now()
      setRecTime(0)
      setIsRecording(true)

      // Timer tick
      timerRef.current = setInterval(() => {
        setRecTime(Math.floor((Date.now() - recStartRef.current) / 1000))
      }, 500)

      // Chunk sender
      intervalRef.current = setInterval(() => {
        const elapsed = (Date.now() - recStartRef.current) / 1000
        sendChunk(Math.max(0, elapsed - CHUNK_MS / 1000))
      }, CHUNK_MS)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setApiError(`Mic error: ${msg}`)
    }
  }

  function stopRecording() {
    clearInterval(intervalRef.current)
    clearInterval(timerRef.current)

    if (mediaRecRef.current) {
      mediaRecRef.current.stop()
      mediaRecRef.current.stream.getTracks().forEach(t => t.stop())
      mediaRecRef.current = null
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close()
      audioCtxRef.current = null
      analyserRef.current = null
    }

    // Finalize live segments
    setSegments(prev => prev.map(s => ({ ...s, live: false })))
    setIsRecording(false)
  }

  function toggleRecording() {
    isRecording ? stopRecording() : startRecording()
  }

  // File upload / drop
  async function handleFile(file: File) {
    const ALLOWED = ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg', 'audio/flac', 'video/mp4', 'video/webm']
    if (!ALLOWED.includes(file.type) && !file.name.match(/\.(mp3|mp4|m4a|wav|webm|ogg|flac|mov|avi)$/i)) {
      setApiError('Unsupported file type. Please use MP3, MP4, WAV, WebM, FLAC, or OGG.')
      return
    }

    setApiError('')
    setIsProcessing(true)
    setStatusMsg(`Transcribing "${file.name}"…`)
    setSegments([])

    try {
      const buf = await file.arrayBuffer()
      const result = await window.api.transcribeFile({ buffer: buf, name: file.name, type: file.type })

      if (result.speakers.length === 0) {
        setSegments([{ id: 'f0', speaker: 0, text: result.text, startTime: 0, endTime: 0 }])
      } else {
        setSegments(
          result.speakers.map((s: SpeakerBlock, i: number) => ({
            id: `f${i}`,
            speaker: s.speaker,
            text: s.text,
            startTime: s.start,
            endTime: s.end,
          })),
        )
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setApiError(msg)
    } finally {
      setIsProcessing(false)
      setStatusMsg('')
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }

  function onFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
    e.target.value = ''
  }

  // Export
  function copyToClipboard() {
    navigator.clipboard.writeText(toTxt(segments))
  }

  async function exportAs(format: 'txt' | 'srt') {
    const text = format === 'srt' ? toSrt(segments) : toTxt(segments)
    await window.api.saveTranscript({ text, format })
  }

  function clearTranscript() {
    setSegments([])
    setApiError('')
  }

  const hasTranscript = segments.length > 0

  return (
    <div className="flex flex-col h-screen bg-bg text-text-primary select-none overflow-hidden">
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}

      {/* Title bar drag region */}
      <div
        className="flex-shrink-0 h-11 flex items-center px-4 border-b border-border"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      >
        <span className="ml-20 text-text-secondary text-sm font-medium tracking-wide" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          Whisper Flow
        </span>
        <div className="ml-auto flex gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          {isProcessing && (
            <span className="text-xs text-text-muted flex items-center gap-1">
              <span className="inline-block w-3 h-3 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              {statusMsg}
            </span>
          )}
          <button
            onClick={() => setShowSettings(true)}
            className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-elevated transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* ── Sidebar ─────────────────────────────────────────── */}
        <aside className="w-56 flex-shrink-0 flex flex-col gap-5 p-5 border-r border-border bg-surface overflow-y-auto">
          {/* Mic button */}
          <div className="flex flex-col items-center gap-3">
            <button
              onClick={toggleRecording}
              className={`relative w-16 h-16 rounded-full flex items-center justify-center transition-all duration-300 ${
                isRecording
                  ? 'bg-record/20 shadow-[0_0_0_8px_rgba(255,59,48,0.12)]'
                  : 'bg-elevated hover:bg-border'
              }`}
            >
              {isRecording && (
                <span className="absolute inset-0 rounded-full bg-record/20 animate-ping" />
              )}
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={isRecording ? '#ff3b30' : '#98989d'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                <line x1="12" y1="19" x2="12" y2="23"/>
                <line x1="8" y1="23" x2="16" y2="23"/>
              </svg>
            </button>

            <div className="text-center">
              <p className={`text-xs font-semibold tracking-widest uppercase ${isRecording ? 'text-record' : 'text-text-muted'}`}>
                {isRecording ? 'Recording' : 'Record'}
              </p>
              {isRecording && (
                <p className="text-text-secondary text-sm font-mono mt-0.5">{fmt(recTime)}</p>
              )}
            </div>

            <div className="w-full">
              <Waveform analyser={analyserRef.current} active={isRecording} />
            </div>
          </div>

          <div className="border-t border-border" />

          {/* File upload */}
          <div>
            <p className="text-text-muted text-xs font-semibold uppercase tracking-wider mb-2">File</p>
            <label
              className={`flex flex-col items-center justify-center gap-2 w-full h-24 rounded-xl border-2 border-dashed cursor-pointer transition-all ${
                isDragging ? 'border-accent bg-accent/10' : 'border-border hover:border-text-muted'
              }`}
              onDragOver={e => { e.preventDefault(); setIsDragging(true) }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
            >
              <input type="file" accept="audio/*,video/*" className="hidden" onChange={onFileInput} />
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={isDragging ? '#0a84ff' : '#636366'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
              <span className="text-text-muted text-xs text-center px-2">
                {isDragging ? 'Drop file' : 'Drop or click\nMP3, WAV, M4A…'}
              </span>
            </label>
          </div>

          <div className="border-t border-border" />

          {/* Export */}
          <div>
            <p className="text-text-muted text-xs font-semibold uppercase tracking-wider mb-2">Export</p>
            <div className="flex flex-col gap-1.5">
              <button
                onClick={copyToClipboard}
                disabled={!hasTranscript}
                className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-text-secondary hover:text-text-primary hover:bg-elevated disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                </svg>
                Copy text
              </button>
              <button
                onClick={() => exportAs('txt')}
                disabled={!hasTranscript}
                className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-text-secondary hover:text-text-primary hover:bg-elevated disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                  <line x1="16" y1="13" x2="8" y2="13"/>
                  <line x1="16" y1="17" x2="8" y2="17"/>
                  <polyline points="10 9 9 9 8 9"/>
                </svg>
                Save as TXT
              </button>
              <button
                onClick={() => exportAs('srt')}
                disabled={!hasTranscript}
                className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-text-secondary hover:text-text-primary hover:bg-elevated disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="23 7 16 12 23 17 23 7"/>
                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
                </svg>
                Save as SRT
              </button>
              {hasTranscript && (
                <button
                  onClick={clearTranscript}
                  className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-text-muted hover:text-record hover:bg-record/10 transition-all mt-1"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="3 6 5 6 21 6"/>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                  </svg>
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="mt-auto">
            {hasTranscript && (
              <p className="text-text-muted text-xs text-center">
                {segments.length} segment{segments.length !== 1 ? 's' : ''}
              </p>
            )}
          </div>
        </aside>

        {/* ── Transcript panel ──────────────────────────────── */}
        <main className="flex-1 flex flex-col overflow-hidden">
          {/* Error banner */}
          {apiError && (
            <div className="flex items-center gap-3 bg-record/10 border-b border-record/20 px-5 py-3">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ff3b30" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              <span className="text-record text-sm flex-1">{apiError}</span>
              <button onClick={() => setApiError('')} className="text-record/60 hover:text-record text-lg leading-none">×</button>
            </div>
          )}

          {!hasTranscript ? (
            /* Empty state */
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-8">
              <div className="w-16 h-16 rounded-2xl bg-surface flex items-center justify-center">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#636366" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                  <line x1="12" y1="19" x2="12" y2="23"/>
                  <line x1="8" y1="23" x2="16" y2="23"/>
                </svg>
              </div>
              <div>
                <p className="text-text-primary font-semibold text-lg mb-1">Ready to transcribe</p>
                <p className="text-text-muted text-sm max-w-xs">
                  Hit <span className="text-text-secondary">Record</span> to start live transcription,
                  or drop an audio file to transcribe it with speaker diarization.
                </p>
              </div>
              <div className="flex gap-3 text-xs text-text-muted mt-2">
                {['MP3', 'MP4', 'WAV', 'M4A', 'FLAC', 'WebM'].map(f => (
                  <span key={f} className="px-2 py-1 rounded bg-elevated">{f}</span>
                ))}
              </div>
            </div>
          ) : (
            /* Transcript */
            <div ref={transcriptRef} className="flex-1 overflow-y-auto p-6">
              {isRecording && (
                <div className="flex items-center gap-2 mb-5">
                  <span className="w-2 h-2 rounded-full bg-record animate-pulse" />
                  <span className="text-record text-xs font-semibold tracking-wider uppercase">Live — {fmt(recTime)}</span>
                </div>
              )}
              {segments.map(seg => (
                <SegmentRow key={seg.id} seg={seg} />
              ))}
              {isProcessing && (
                <div className="flex items-center gap-2 text-text-muted text-sm mt-2">
                  <span className="inline-block w-3 h-3 border-2 border-text-muted border-t-transparent rounded-full animate-spin" />
                  {statusMsg}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
