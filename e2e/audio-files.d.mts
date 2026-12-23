export const LOUD: number
export const QUIET: number
export function writeVbrMp3(path: string, options: { seconds: number; gainAt?: (time: number) => number; bitrateAt?: (frame: number) => number }): number
export function writeUnsizedWav(path: string, options: { seconds: number; declared: number; amplitudeAt?: (time: number) => number; sampleRate?: number }): void
export function writeFlac(path: string, options: { seconds: number; sampleRate?: number }): number
export function writeOggOpus(path: string, options: { packets: Uint8Array[]; description: Uint8Array }): void
