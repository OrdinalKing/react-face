// Minimal static server for the production build (Node 12 built-ins only).
// getUserMedia requires a secure context, and http://localhost counts as one.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT) || 5000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.map': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon'
};

http
  .createServer((req, res) => {
    const requested = decodeURIComponent(req.url.split('?')[0]);
    let filePath = path.join(ROOT, requested === '/' ? 'index.html' : requested);

    // keep requests inside dist/
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        filePath = path.join(ROOT, 'index.html'); // SPA fallback
      }
      fs.readFile(filePath, (readErr, body) => {
        if (readErr) {
          res.writeHead(404).end('Not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
        res.end(body);
      });
    });
  })
  .listen(PORT, () => {
    console.log(`Serving dist/ at http://localhost:${PORT}`);
  });
