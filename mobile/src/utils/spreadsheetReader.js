/**
 * Small, dependency-free spreadsheet reader for bank statements.
 *
 *  - .xlsx  : ZIP + XML, unzipped with the platform's DecompressionStream (browsers, Node 18+), or with an
 *             inflate function supplied through setInflateRaw() (React Native, which has no DecompressionStream)
 *  - .xls   : most Indian net-banking "Excel" downloads are really HTML tables or tab-separated text;
 *             both are handled. Genuine Excel-97 binary files are reported with a clear message.
 *
 * Returns rows as arrays of cell values (strings or numbers), the same shape parseCSV() produces.
 */

// This file is shared word-for-word by the web app and the mobile app (npm run check:shared).

/** Text decoding that also works where TextDecoder is missing or only knows UTF-8. */
export function decodeBytes(bytes, encoding = 'utf-8') {
  if (encoding !== 'utf-16le' && typeof TextDecoder !== 'undefined') {
    try {
      return new TextDecoder(encoding).decode(bytes)
    } catch {
      // fall through to the manual decoders
    }
  }
  if (encoding === 'utf-16le') {
    let out = ''
    for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8))
    return out
  }
  let out = ''
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++]
    let cp = b
    if (b >= 0xf0) cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
    else if (b >= 0xe0) cp = ((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
    else if (b >= 0xc0) cp = ((b & 0x1f) << 6) | (bytes[i++] & 0x3f)
    else if (b >= 0x80) cp = 0xfffd
    out += String.fromCodePoint(cp)
  }
  return out
}

// ---------------------------------------------------------------------------
// ZIP
// ---------------------------------------------------------------------------

let inflateRawImpl = null

/** Lets a platform without DecompressionStream (React Native) supply its own raw-deflate decoder. */
export function setInflateRaw(fn) {
  inflateRawImpl = fn
}

async function inflateRaw(bytes) {
  if (inflateRawImpl) return new Uint8Array(await inflateRawImpl(bytes))
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This device cannot open Excel files. Save the statement as CSV and import that instead.')
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Reads the entries of a ZIP archive. Returns Map(name -> () => Promise<Uint8Array>). */
export function listZipEntries(buffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // End-of-central-directory record: scan backwards for its signature
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('This file is not a valid Excel (.xlsx) file.')
  const count = view.getUint16(eocd + 10, true)
  let ptr = view.getUint32(eocd + 16, true)
  const entries = new Map()
  for (let n = 0; n < count; n++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break
    const method = view.getUint16(ptr + 10, true)
    const compressedSize = view.getUint32(ptr + 20, true)
    const nameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const localOffset = view.getUint32(ptr + 42, true)
    const name = decodeBytes(bytes.subarray(ptr + 46, ptr + 46 + nameLen))
    entries.set(name, async () => {
      const localNameLen = view.getUint16(localOffset + 26, true)
      const localExtraLen = view.getUint16(localOffset + 28, true)
      const start = localOffset + 30 + localNameLen + localExtraLen
      const data = bytes.subarray(start, start + compressedSize)
      if (method === 0) return data
      if (method === 8) return inflateRaw(data)
      throw new Error('Unsupported compression in this Excel file. Save it as CSV and try again.')
    })
    ptr += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

// ---------------------------------------------------------------------------
// XML helpers (regex based so the reader also runs under Node for tests)
// ---------------------------------------------------------------------------

export function decodeXml(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

function attr(tag, name) {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)
  return m ? decodeXml(m[1]) : null
}

function textOf(xml) {
  let out = ''
  const re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g
  let m
  while ((m = re.exec(xml))) out += m[1]
  return decodeXml(out)
}

function columnIndex(ref) {
  const letters = /^[A-Z]+/.exec(ref || '')?.[0] || ''
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

// ---------------------------------------------------------------------------
// XLSX
// ---------------------------------------------------------------------------

export function parseSharedStrings(xml) {
  const out = []
  const re = /<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g
  let m
  while ((m = re.exec(xml))) out.push(textOf(m[1]))
  return out
}

export function parseSheetXml(xml, shared = []) {
  const rows = []
  const rowRe = /<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g
  let rm
  while ((rm = rowRe.exec(xml))) {
    const rowNum = Number(attr(rm[1], 'r')) || rows.length + 1
    const row = []
    const cellRe = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g
    let cm
    let col = 0
    while ((cm = cellRe.exec(rm[2] || ''))) {
      const ref = attr(cm[1], 'r')
      if (ref) col = columnIndex(ref)
      const type = attr(cm[1], 't') || 'n'
      const body = cm[2] || ''
      const v = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1]
      let value = ''
      if (type === 's') value = shared[Number(v)] ?? ''
      else if (type === 'inlineStr') value = textOf(body)
      else if (type === 'str' || type === 'e' || type === 'd') value = v !== undefined ? decodeXml(v) : ''
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE'
      else if (v !== undefined && v !== '') value = Number(v)
      while (row.length < col) row.push('')
      row[col] = typeof value === 'string' ? value.trim() : value
      col++
    }
    while (rows.length < rowNum - 1) rows.push([])
    rows[rowNum - 1] = row
  }
  return rows.filter((r) => r.some((v) => v !== ''))
}

async function readXlsx(buffer) {
  const entries = listZipEntries(buffer)
  const read = async (name) => (entries.has(name) ? decodeBytes(await entries.get(name)()) : null)
  const shared = parseSharedStrings((await read('xl/sharedStrings.xml')) || '')

  // Sheets in workbook order
  const workbook = (await read('xl/workbook.xml')) || ''
  const rels = (await read('xl/_rels/workbook.xml.rels')) || ''
  const targets = new Map()
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id')
    const target = attr(m[0], 'Target')
    if (id && target) targets.set(id, target.replace(/^\/?(xl\/)?/, 'xl/'))
  }
  const sheetFiles = []
  for (const m of workbook.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
    const rid = attr(m[0], 'r:id')
    if (rid && targets.has(rid)) sheetFiles.push(targets.get(rid))
  }
  if (!sheetFiles.length) {
    sheetFiles.push(...[...entries.keys()].filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort())
  }
  const sheets = []
  for (const file of sheetFiles) {
    const xml = await read(file)
    if (xml) sheets.push(parseSheetXml(xml, shared))
  }
  return sheets
}

// ---------------------------------------------------------------------------
// HTML tables (".xls" exports that are really web pages)
// ---------------------------------------------------------------------------

export function parseHtmlTables(html) {
  const rows = []
  for (const tr of String(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const row = []
    for (const td of tr[1].matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi)) {
      const text = decodeXml(td[2].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
      row.push(text)
      const span = Number(/colspan="?(\d+)/i.exec(td[1])?.[1] || 1)
      for (let i = 1; i < span; i++) row.push('')
    }
    if (row.some((v) => v !== '')) rows.push(row)
  }
  return rows
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Reads an Excel-like file. Returns an array of sheets (each an array of rows).
 * Text-based files return a single sheet; the caller supplies a CSV parser for that case.
 */
export async function readSpreadsheet(buffer, parseText) {
  const bytes = new Uint8Array(buffer)
  // ZIP (xlsx / xlsm / ods-like)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(buffer)
  // Excel 97-2003 binary (OLE compound file)
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    throw new Error('This is an old Excel 97 file. Open it in Excel or Google Sheets and save it as .xlsx or CSV, or download the CSV version from net banking.')
  }
  let text = decodeBytes(bytes)
  if (text.includes('�') && !/<t[dr]\b/i.test(text)) text = decodeBytes(bytes, 'utf-16le')
  if (/<table\b/i.test(text)) return [parseHtmlTables(text)]
  return [parseText(text)]
}
