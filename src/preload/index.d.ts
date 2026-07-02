export interface SpeakerBlock {
  speaker: number
  text: string
  start: number
  end: number
}

export interface ElectronAPI {
  getApiKey(): Promise<string>
  setApiKey(key: string): Promise<void>
  transcribeChunk(buffer: ArrayBuffer): Promise<{ text: string }>
  transcribeFile(payload: { buffer: ArrayBuffer; name: string; type: string }): Promise<{
    text: string
    speakers: SpeakerBlock[]
  }>
  saveTranscript(payload: { text: string; format: 'txt' | 'srt' }): Promise<void>
}

declare global {
  interface Window {
    api: ElectronAPI
  }
}
