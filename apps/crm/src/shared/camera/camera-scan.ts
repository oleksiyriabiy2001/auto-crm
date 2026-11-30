// Plain rules for camera scanning (SCN-2), kept apart from the browser APIs so
// they can be tested.

export type CameraErrorKind = 'denied' | 'noCamera' | 'busy' | 'unsupported' | 'unknown'

// Why the camera did not start, from getUserMedia's error. A browser without
// camera access (no secure context, no mediaDevices) fails with a TypeError.
export const cameraErrorKind = (error: unknown): CameraErrorKind => {
  if (error instanceof TypeError) return 'unsupported'
  if (!(error instanceof DOMException)) return 'unknown'
  switch (error.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'noCamera'
    case 'NotReadableError':
      return 'busy'
    default:
      return 'unknown'
  }
}

// The camera sees the same barcode on many frames in a row. A code counts once
// until it has been out of view for `pauseMs`; another code counts at once.
export const createRepeatFilter = (pauseMs: number) => {
  let last: { code: string, seenAt: number } | null = null
  return (code: string, now: number): boolean => {
    const repeat = last !== null && last.code === code && now - last.seenAt < pauseMs
    last = { code, seenAt: now }
    return repeat
  }
}
