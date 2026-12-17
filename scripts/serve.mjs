import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf'};
const server = createServer(async (request, response) => {
  try {
    if (!['GET','HEAD'].includes(request.method)) {
      response.writeHead(405, {Allow:'GET, HEAD'}).end();
      return;
    }
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/config.js' && process.env.MERIT_TEST_FIXTURE === '1') {
      response.writeHead(200, {'Content-Type':'text/javascript','Cache-Control':'no-store'});
      response.end("export const localFixture=true, projectUrl='', publishableKey='';");
      return;
    }
    if (url.pathname === '/vendor/supabase.js') {
      response.writeHead(200, {'Content-Type':'text/javascript'});
      createReadStream(new URL('../node_modules/@supabase/supabase-js/dist/umd/supabase.js',import.meta.url)).pipe(response);
      return;
    }
    const filename = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
    if (!filename.startsWith(root) || !(await stat(filename)).isFile()) throw new Error('Not found');
    response.writeHead(200, {
      'Content-Type': types[path.extname(filename)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Permissions-Policy': (process.env.MERIT_TEST_FIXTURE === '1' ? 'camera=(self)' : 'camera=()') + ', microphone=(), display-capture=()',
      'Content-Security-Policy': "default-src 'self'; connect-src 'self' https://iufavhgyvbkznonwpymq.supabase.co; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    });
    if (request.method === 'HEAD') return response.end();
    createReadStream(filename).pipe(response);
  } catch {
    response.writeHead(404).end('Not found');
  }
});
server.listen(Number(process.env.MERIT_PORT ?? 4173), '127.0.0.1', () => {
  console.log('Merit http://localhost:' + server.address().port);
});
