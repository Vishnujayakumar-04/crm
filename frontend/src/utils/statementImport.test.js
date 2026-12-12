import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import {
  parseCSV,
  parseStatementDate,
  parseAmount,
  detectColumns,
  suggestCategory,
  cleanDescription,
  parseStatementRows,
  toRecords,
  learnCategories
} from './statementImport.js'
import { readSpreadsheet, parseHtmlTables, parseSheetXml, parseSharedStrings, setInflateRaw, decodeBytes } from './spreadsheetReader.js'

test('parseCSV handles quotes, embedded commas, CRLF and BOM', () => {
  const rows = parseCSV('﻿Date,Narration,Amount\r\n01/11/2026,"SWIGGY, BANGALORE",250.00\r\n02/11/2026,"He said ""hi""",10\r\n\r\n')
  assert.deepEqual(rows, [
    ['Date', 'Narration', 'Amount'],
    ['01/11/2026', 'SWIGGY, BANGALORE', '250.00'],
    ['02/11/2026', 'He said "hi"', '10']
  ])
})

test('parseCSV detects semicolon and tab delimiters', () => {
  assert.deepEqual(parseCSV('a;b;c\n1;2;3'), [['a', 'b', 'c'], ['1', '2', '3']])
  assert.deepEqual(parseCSV('a\tb\n1\t2'), [['a', 'b'], ['1', '2']])
})

test('parseStatementDate reads Indian day-first formats', () => {
  assert.equal(parseStatementDate('05/11/2026'), '2026-11-05')
  assert.equal(parseStatementDate('05-11-26'), '2026-11-05')
  assert.equal(parseStatementDate('5.11.2026'), '2026-11-05')
  assert.equal(parseStatementDate('05-Nov-2026'), '2026-11-05')
  assert.equal(parseStatementDate('5 Sept 2026'), '2026-09-05')
  assert.equal(parseStatementDate('Nov 5, 2026'), '2026-11-05')
  assert.equal(parseStatementDate('2026-11-05'), '2026-11-05')
  assert.equal(parseStatementDate('05/11/2026 14:32:10'), '2026-11-05')
  assert.equal(parseStatementDate(46331), '2026-11-05') // Excel serial
  assert.equal(parseStatementDate('31/02/2026'), null)
  assert.equal(parseStatementDate('Opening Balance'), null)
  assert.equal(parseStatementDate(''), null)
})

test('parseAmount handles Indian formatting and Dr/Cr markers', () => {
  assert.equal(parseAmount('1,23,456.78'), 123456.78)
  assert.equal(parseAmount('₹ 500'), 500)
  assert.equal(parseAmount('INR 20.5'), 20.5)
  assert.equal(parseAmount('(200.00)'), -200)
  assert.equal(parseAmount('1,000.00 Dr'), -1000)
  assert.equal(parseAmount('1,000.00Cr'), 1000)
  assert.equal(parseAmount('-50'), -50)
  assert.ok(Number.isNaN(parseAmount('')))
  assert.ok(Number.isNaN(parseAmount('abc')))
  assert.equal(parseAmount(42), 42)
})

const HDFC = [
  ['HDFC BANK Ltd.', '', '', '', '', '', ''],
  ['Account No : XXXXXXXX1234', '', '', '', '', '', ''],
  ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'],
  ['01/11/26', 'SALARY NOV 2026 ACME PVT LTD', '0000123', '01/11/26', '', '45,000.00', '52,000.00'],
  ['02/11/26', 'UPI-SWIGGY-SWIGGY@ICICI-ICIC0000001-123456-PAYMENT', '123456', '02/11/26', '320.00', '', '51,680.00'],
  ['03/11/26', 'POS 4321XXXX BIGBASKET BANGALORE', '0000', '03/11/26', '1,250.50', '', '50,429.50'],
  ['03/11/26', 'UPI/998877/RAVI KUMAR/ravi@oksbi', '998877', '03/11/26', '2,000.00', '', '48,429.50'],
  ['04/11/26', 'NEFT CR-INTEREST', '', '04/11/26', '', '12.00', '48,441.50'],
  ['', '*** End of statement ***', '', '', '', '', '']
]

test('detectColumns skips the account header block', () => {
  const d = detectColumns(HDFC)
  assert.equal(d.headerIndex, 2)
  assert.equal(d.columns.date, 0)
  assert.equal(d.columns.description, 1)
  assert.equal(d.columns.debit, 4)
  assert.equal(d.columns.credit, 5)
  assert.equal(d.columns.balance, 6)
})

test('parseStatementRows turns debit/credit columns into expenses and income', () => {
  const r = parseStatementRows(HDFC)
  assert.equal(r.error, null)
  assert.equal(r.transactions.length, 5)
  const byDesc = Object.fromEntries(r.transactions.map((t) => [t.rawDescription, t]))
  const salary = byDesc['SALARY NOV 2026 ACME PVT LTD']
  assert.equal(salary.type, 'income')
  assert.equal(salary.amount, 45000)
  assert.equal(salary.category, 'Salary')
  assert.equal(salary.date, '2026-11-01')
  const swiggy = byDesc['UPI-SWIGGY-SWIGGY@ICICI-ICIC0000001-123456-PAYMENT']
  assert.equal(swiggy.type, 'expense')
  assert.equal(swiggy.amount, 320)
  assert.equal(swiggy.category, 'Food')
  assert.equal(byDesc['POS 4321XXXX BIGBASKET BANGALORE'].category, 'Groceries')
  assert.equal(byDesc['POS 4321XXXX BIGBASKET BANGALORE'].amount, 1250.5)
  assert.equal(byDesc['NEFT CR-INTEREST'].category, 'Interest')
  // newest first
  assert.equal(r.transactions[0].date, '2026-11-04')
})

test('single Amount column with Dr/Cr flag (Kotak style)', () => {
  const rows = [
    ['Sl. No.', 'Transaction Date', 'Value Date', 'Description', 'Chq / Ref No.', 'Amount', 'Dr / Cr', 'Balance'],
    ['1', '05-11-2026', '05-11-2026', 'NETFLIX.COM', '', '649.00', 'DR', '10,000.00'],
    ['2', '06-11-2026', '06-11-2026', 'REFUND AMAZON', '', '199.00', 'CR', '10,199.00']
  ]
  const r = parseStatementRows(rows)
  const [refund, netflix] = r.transactions
  assert.equal(netflix.type, 'expense')
  assert.equal(netflix.category, 'Subscriptions')
  assert.equal(refund.type, 'income')
  assert.equal(refund.category, 'Refund')
})

test('signed amount column: negatives are spending, positives are income', () => {
  const rows = [
    ['Date', 'Description', 'Amount'],
    ['2026-11-05', 'Uber trip', '-230.00'],
    ['2026-11-06', 'Freelance invoice 42', '8000']
  ]
  const r = parseStatementRows(rows)
  assert.equal(r.transactions.find((t) => t.amount === 230).type, 'expense')
  assert.equal(r.transactions.find((t) => t.amount === 230).category, 'Travel')
  assert.equal(r.transactions.find((t) => t.amount === 8000).type, 'income')
})

test('unsigned amount column (credit card statement): all spends, Cr suffix is a refund', () => {
  const rows = [
    ['Date', 'Transaction Details', 'Amount (in Rs.)'],
    ['05/11/2026', 'ZOMATO', '450.00'],
    ['06/11/2026', 'PAYMENT RECEIVED THANK YOU', '5,000.00 Cr']
  ]
  const r = parseStatementRows(rows)
  assert.equal(r.transactions.find((t) => t.amount === 450).type, 'expense')
  assert.equal(r.transactions.find((t) => t.amount === 5000).type, 'income')
})

test('re-importing the same statement flags every row as a duplicate', () => {
  const first = parseStatementRows(HDFC)
  let n = 0
  const { expenses, income } = toRecords(first.transactions, { newId: () => `id-${++n}`, account: 'HDFC' })
  assert.equal(expenses.length, 3)
  assert.equal(income.length, 2)
  assert.equal(expenses[0].source, 'import')
  assert.equal(expenses[0].account, 'HDFC')
  assert.ok(expenses.every((e) => e.importRef))
  const second = parseStatementRows(HDFC, { existing: { expenses, income } })
  assert.ok(second.transactions.every((t) => t.duplicate && !t.include))
})

test('identical rows inside one statement are both kept', () => {
  const rows = [
    ['Date', 'Description', 'Debit', 'Credit'],
    ['05/11/2026', 'TEA STALL', '20', ''],
    ['05/11/2026', 'TEA STALL', '20', '']
  ]
  const r = parseStatementRows(rows)
  assert.equal(r.transactions.length, 2)
  assert.ok(r.transactions.every((t) => t.include))
  assert.notEqual(r.transactions[0].importRef, r.transactions[1].importRef)
})

test('a manually-added expense with the same day and amount is flagged as a possible duplicate', () => {
  const rows = [
    ['Date', 'Description', 'Debit', 'Credit'],
    ['05/11/2026', 'UPI/1/SWIGGY/x@ybl', '320', ''],
    ['05/11/2026', 'UPI/2/ZOMATO/x@ybl', '320', '']
  ]
  const existing = { expenses: [{ date: '2026-11-05', amount: 320, description: 'Dinner', category: 'Food' }], income: [] }
  const r = parseStatementRows(rows, { existing })
  assert.equal(r.transactions.filter((t) => t.possibleDuplicate).length, 1)
  assert.equal(r.transactions.filter((t) => t.include).length, 1)
})

test('categories learned from your own entries beat the built-in rules', () => {
  const learned = learnCategories([{ description: 'UPI/123/RAVI KUMAR/ravi@oksbi', category: 'Rent' }], [])
  assert.equal(suggestCategory('UPI/456/RAVI KUMAR/ravi@oksbi', 'expense', learned), 'Rent')
  assert.equal(suggestCategory('Something unknown', 'expense', learned), 'Other')
})

test('cleanDescription extracts the merchant from UPI narrations', () => {
  assert.equal(cleanDescription('UPI/998877/RAVI KUMAR/ravi@oksbi'), 'Ravi Kumar')
  assert.equal(cleanDescription('NEFT CR-INTEREST'), 'NEFT CR-INTEREST')
  assert.equal(cleanDescription('UPI-SWIGGY-SWIGGY@ICICI-ICIC0000001-123456-PAYMENT'), 'Swiggy')
})

test('files without date/amount columns give a helpful error', () => {
  const r = parseStatementRows([['Name', 'Phone'], ['A', '1']])
  assert.match(r.error, /Date and Amount/)
  assert.equal(r.transactions.length, 0)
})

// --- Excel reader -----------------------------------------------------------

function zip(files) {
  const enc = new TextEncoder()
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = enc.encode(name)
    const data = deflateRawSync(enc.encode(content))
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt16LE(nameBytes.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameBytes, data)
    centrals.push(central, nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 8)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  const buf = Buffer.concat([...locals, cd, end])
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
}

test('reads a real .xlsx structure (shared strings, serial dates, sparse cells)', async () => {
  const xlsx = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Statement" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Txn Date</t></si><si><t>Description</t></si><si><t>Debit</t></si><si><t>Credit</t></si><si><r><t>AMAZON </t></r><r><t>&amp; CO</t></r></si></sst>',
    'xl/worksheets/sheet1.xml':
      '<worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="inlineStr"><is><t>SBI Account Statement</t></is></c></row>' +
      '<row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3" t="s"><v>1</v></c><c r="C3" t="s"><v>2</v></c><c r="D3" t="s"><v>3</v></c></row>' +
      '<row r="4"><c r="A4" s="1"><v>46331</v></c><c r="B4" t="s"><v>4</v></c><c r="C4"><v>1499</v></c></row>' +
      '<row r="5"><c r="A5" t="str"><v>06/11/2026</v></c><c r="B5" t="inlineStr"><is><t>SALARY</t></is></c><c r="D5"><v>45000</v></c></row>' +
      '</sheetData></worksheet>'
  })
  const sheets = await readSpreadsheet(xlsx, parseCSV)
  assert.equal(sheets.length, 1)
  const r = parseStatementRows(sheets[0])
  assert.equal(r.error, null)
  const amazon = r.transactions.find((t) => t.amount === 1499)
  assert.equal(amazon.date, '2026-11-05')
  assert.equal(amazon.rawDescription, 'AMAZON & CO')
  assert.equal(amazon.type, 'expense')
  assert.equal(amazon.category, 'Shopping')
  const salary = r.transactions.find((t) => t.amount === 45000)
  assert.equal(salary.type, 'income')
})

test('phone path: no DecompressionStream / TextDecoder, inflate supplied by the app', async () => {
  const savedDS = globalThis.DecompressionStream
  const savedTD = globalThis.TextDecoder
  let calls = 0
  try {
    globalThis.DecompressionStream = undefined
    globalThis.TextDecoder = undefined
    setInflateRaw((bytes) => {
      calls++
      return inflateRawSync(bytes)
    })
    const xlsx = zip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml':
        '<worksheet><sheetData>' +
        '<row r="1"><c t="inlineStr"><is><t>Date</t></is></c><c t="inlineStr"><is><t>Narration</t></is></c><c t="inlineStr"><is><t>Withdrawal Amt.</t></is></c><c t="inlineStr"><is><t>Deposit Amt.</t></is></c></row>' +
        '<row r="2"><c t="str"><v>08/11/2026</v></c><c t="inlineStr"><is><t>UPI-ZOMATO ₹ café</t></is></c><c><v>450</v></c></row>' +
        '</sheetData></worksheet>'
    })
    const sheets = await readSpreadsheet(xlsx, parseCSV)
    const r = parseStatementRows(sheets[0])
    assert.equal(r.error, null)
    assert.equal(r.transactions.length, 1)
    assert.equal(r.transactions[0].amount, 450)
    assert.equal(r.transactions[0].category, 'Food')
    assert.match(r.transactions[0].rawDescription, /café/)
    assert.ok(calls >= 3)
    // manual UTF-8 and UTF-16 decoding
    assert.equal(decodeBytes(Buffer.from('₹1,250 café 😀', 'utf8')), '₹1,250 café 😀')
    assert.equal(decodeBytes(Buffer.from('Date\tAmount', 'utf16le'), 'utf-16le'), 'Date\tAmount')
  } finally {
    setInflateRaw(null)
    globalThis.DecompressionStream = savedDS
    globalThis.TextDecoder = savedTD
  }
})

test('reads HTML-table ".xls" exports', async () => {
  const html = '<html><body><table><tr><th>Date</th><th>Particulars</th><th>Withdrawals</th><th>Deposits</th></tr>' +
    '<tr><td>07/11/2026</td><td>PETROL HPCL&nbsp;PUMP</td><td>2,000.00</td><td></td></tr></table></body></html>'
  const sheets = await readSpreadsheet(new TextEncoder().encode(html).buffer, parseCSV)
  const r = parseStatementRows(sheets[0])
  assert.equal(r.transactions.length, 1)
  assert.equal(r.transactions[0].category, 'Fuel')
  assert.equal(r.transactions[0].amount, 2000)
})

test('reads tab-separated ".xls" exports and rejects Excel 97 binaries clearly', async () => {
  const tsv = 'Txn Date\tDescription\tDebit\tCredit\n08/11/2026\tAIRTEL RECHARGE\t299\t\n'
  const sheets = await readSpreadsheet(new TextEncoder().encode(tsv).buffer, parseCSV)
  assert.equal(parseStatementRows(sheets[0]).transactions[0].category, 'Bills')
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]).buffer
  await assert.rejects(() => readSpreadsheet(ole, parseCSV), /old Excel 97 file/)
})

test('xml helpers', () => {
  assert.deepEqual(parseSharedStrings('<sst><si><t xml:space="preserve"> a </t></si></sst>'), [' a '])
  assert.deepEqual(parseSheetXml('<sheetData><row r="1"><c r="C1"><v>5</v></c></row></sheetData>'), [['', '', 5]])
  assert.deepEqual(parseHtmlTables('<table><tr><td colspan="2">x</td><td>y</td></tr></table>'), [['x', '', 'y']])
})
