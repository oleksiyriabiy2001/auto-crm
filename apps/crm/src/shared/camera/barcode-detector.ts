import type { BarcodeDetector as PonyfillDetector, BarcodeFormat } from 'barcode-detector/ponyfill'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// SCN-5: the formats the app reads.
const FORMATS: BarcodeFormat[] = ['ean_13', 'ean_8', 'upc_a', 'code_128']

export interface Detector {
  detect: (source: HTMLVideoElement) => Promise<readonly { rawValue: string }[]>
}

// The browser's own BarcodeDetector where it reads every format we need
// (Chrome on Android), otherwise the WebAssembly one (iOS, most desktops).
// Its WASM file is served from the app's own build, not the package's default
// CDN, so the service worker precaches it and scanning works offline. The
// app depends on the zxing-wasm version barcode-detector uses; update them
// together.
export const createBarcodeDetector = async (): Promise<Detector> => {
  const native = (globalThis as { BarcodeDetector?: typeof PonyfillDetector }).BarcodeDetector
  if (native) {
    const supported = await native.getSupportedFormats()
    if (FORMATS.every((format) => supported.includes(format))) return new native({ formats: FORMATS })
  }
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill')
  prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
  })
  return new BarcodeDetector({ formats: FORMATS })
}
