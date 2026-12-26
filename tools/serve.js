// ローカル確認用の簡易サーバー（依存なし）: node tools/serve.js [port]
// 同じWi-FiのiPadから http://<PCのIP>:8080 で開けます。
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const root = process.env.SERVE_ROOT ? path.resolve(process.env.SERVE_ROOT) : path.join(__dirname, '..'), port = Number(process.argv[2]) || 8080;
// GitHub Pages と同じサブディレクトリで確認する場合: node tools/serve.js 8080 eito-app
const base = ('/' + (process.argv[3] || '').replace(/^.*?([^/:\\]*)[/\\]*$/, '$1') + '/').replace(/\/+/g, '/');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (base !== '/') { if (p + '/' === base) { res.writeHead(301, { Location: base }); return res.end(); } if (!p.startsWith(base)) { res.writeHead(404); return res.end('not found'); } p = '/' + p.slice(base.length); }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.normalize(path.join(root, p));
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}).listen(port, () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('http://localhost:' + port + base + ips.map(ip => '\nhttp://' + ip + ':' + port + base).join(''));
});
