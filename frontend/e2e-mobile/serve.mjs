// Tiny static server for the mobile app's web build (mobile/dist-e2e). Any unknown path
// falls back to index.html, like a phone app with one screen.
// usage: node e2e-mobile/serve.mjs [port]
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../mobile/dist-e2e')
const port = Number(process.argv[2] || 5175)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.css': 'text/css' }

if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error('mobile/dist-e2e is missing. Run `npm run build:web:e2e` in mobile/ first.')
  process.exit(1)
}

http
  .createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    let file = path.join(root, urlPath)
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html')
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
    fs.createReadStream(file).pipe(res)
  })
  .listen(port, '127.0.0.1', () => console.log(`mobile web build on http://127.0.0.1:${port}`))
