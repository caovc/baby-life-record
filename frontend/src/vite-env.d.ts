/// <reference types="vite/client" />

interface BabyShareBridge {
  saveAndShareCsv(fileName: string, csv: string): string
}

interface Window {
  babyShare?: BabyShareBridge
  babyRemind?: {
    checkPermission(): string
    requestPermission(): string
    schedule(json: string): string
    cancelAll(): string
  }
}
