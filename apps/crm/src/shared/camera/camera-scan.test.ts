import { describe, expect, it } from 'vitest'

import { cameraErrorKind, createRepeatFilter } from './camera-scan'

describe('cameraErrorKind', () => {
  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'noCamera'],
    ['OverconstrainedError', 'noCamera'],
    ['NotReadableError', 'busy'],
    ['AbortError', 'unknown'],
  ] as const)('reads %s as %s', (name, kind) => {
    expect(cameraErrorKind(new DOMException('x', name))).toBe(kind)
  })

  it('reads a browser without camera access (no mediaDevices) as unsupported', () => {
    expect(cameraErrorKind(new TypeError('getUserMedia is not a function'))).toBe('unsupported')
  })
})

describe('createRepeatFilter', () => {
  it('lets a code through once while the camera keeps seeing it, and again after a pause', () => {
    const isRepeat = createRepeatFilter(2000)
    expect(isRepeat('4820000000017', 0)).toBe(false)
    expect(isRepeat('4820000000017', 500)).toBe(true)
    expect(isRepeat('4820000000017', 2400)).toBe(true) // still in view: each sighting extends the pause
    expect(isRepeat('4820000000017', 4500)).toBe(false)
  })

  it('lets a different code through at once', () => {
    const isRepeat = createRepeatFilter(2000)
    expect(isRepeat('4820000000017', 0)).toBe(false)
    expect(isRepeat('4011558000000', 100)).toBe(false)
    expect(isRepeat('4820000000017', 200)).toBe(false)
  })
})
