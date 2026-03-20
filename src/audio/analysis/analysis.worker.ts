import { analyze } from './analyze'
import type { AnalysisInput } from './analyze'

self.onmessage = ({ data }: MessageEvent<AnalysisInput>) => self.postMessage(analyze(data))
