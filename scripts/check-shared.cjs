// The web app and the mobile app share these files word for word.
// Edit the copy in frontend/, then copy it over the mobile one (or the other way round).
const fs = require('fs')
const path = require('path')

const SHARED = [
  ['frontend/src/utils/portfolioSync.js', 'mobile/src/utils/portfolioSync.js'],
  ['frontend/src/utils/statementImport.js', 'mobile/src/utils/statementImport.js'],
  ['frontend/src/utils/spreadsheetReader.js', 'mobile/src/utils/spreadsheetReader.js'],
  ['frontend/src/ui/format.js', 'mobile/src/ui/format.js']
]

const root = path.join(__dirname, '..')
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n')
const different = SHARED.filter(([a, b]) => read(a) !== read(b))
if (different.length) {
  for (const [a, b] of different) console.error(`${a} and ${b} differ - copy one over the other`)
  process.exit(1)
}
console.log(`shared code in sync (${SHARED.length} files)`)
