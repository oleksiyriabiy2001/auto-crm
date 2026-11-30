// The part of papaparse the app uses. @types/papaparse is not used: it pulls
// Node's global types into the browser app.
declare module 'papaparse' {
  interface ParseResult {
    data: string[][]
    errors: { type: string, code: string, message: string, row?: number }[]
    meta: { delimiter: string }
  }
  const Papa: {
    parse: (input: string, config: { delimiter?: string, skipEmptyLines?: boolean | 'greedy' }) => ParseResult
  }
  export default Papa
}
