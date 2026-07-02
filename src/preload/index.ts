import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  getApiKey: (): Promise<string> =>
    ipcRenderer.invoke('get-api-key'),

  setApiKey: (key: string): Promise<void> =>
    ipcRenderer.invoke('set-api-key', key),

  transcribeChunk: (buffer: ArrayBuffer): Promise<{ text: string }> =>
    ipcRenderer.invoke('transcribe-chunk', buffer),

  transcribeFile: (payload: {
    buffer: ArrayBuffer
    name: string
    type: string
  }): Promise<{
    text: string
    speakers: Array<{ speaker: number; text: string; start: number; end: number }>
  }> => ipcRenderer.invoke('transcribe-file', payload),

  saveTranscript: (payload: { text: string; format: 'txt' | 'srt' }): Promise<void> =>
    ipcRenderer.invoke('save-transcript', payload),
})
