import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/planner.mjs', ['planner.mjs', 'text/javascript']]
]);

const port = Number(process.env.MARGIN_HOURS_PORT ?? 4587);
createServer(async (request, response) => {
  const asset = assets.get(new URL(request.url, 'http://localhost').pathname);
  if (!asset) {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    const body = await readFile(new URL(asset[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8' }).end(body);
  } catch {
    response.writeHead(500).end('Could not read the requested file.');
  }
}).listen(port, '127.0.0.1', () => console.log('Margin Hours: http://127.0.0.1:' + port));
