import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openLibrary } from './library.js';

const directory = dirname(fileURLToPath(import.meta.url));
const corpus = process.env.RAG_DATA_DIR || resolve(directory, '../data/processed');
const api = new URL(process.env.RAG_API_URL || 'http://127.0.0.1:8000');
if (!['http:', 'https:'].includes(api.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(api.hostname)) {
  throw new Error('RAG_API_URL must point to a local backend.');
}
const assets = {
  '/': ['html/index.html', 'text/html'],
  '/css/styles.css': ['css/styles.css', 'text/css'],
  '/js/app.js': ['js/app.js', 'text/javascript'],
  '/styles.css': ['css/styles.css', 'text/css'],
  '/app.js': ['js/app.js', 'text/javascript'],
};
const library = await openLibrary(corpus).catch(error => {
  console.error('Unable to load local library:', error.message);
  return null;
});
function reply(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function backend(path, body) {
  return fetch(new URL(path, api), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(body ? 120_000 : 2_000),
    redirect: 'error',
  });
}
async function readInput(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return null;
  const parts = [];
  let length = 0;
  for await (const part of req) {
    length += part.length;
    if (length > 40_000) return null;
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { return null; }
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && Object.hasOwn(assets, url.pathname)) {
      const [name, type] = assets[url.pathname];
      const content = await readFile(resolve(directory, 'public', name));
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      return res.end(content);
    }
    if (req.method === 'GET' && url.pathname === '/api/status') {
      const response = await backend('/health').catch(() => null);
      const state = response?.ok ? await response.json().catch(() => null) : null;
      return reply(res, 200, { library: Boolean(library), ai: state?.status === 'ok', sources: library?.sources || [] });
    }
    if (req.method === 'GET' && url.pathname === '/api/search') {
      if (!library) return reply(res, 503, { error: 'The processed library is unavailable. Check RAG_DATA_DIR.' });
      const query = url.searchParams.get('q')?.trim() || '';
      if (query.length < 2 || query.length > 2000) return reply(res, 400, { error: 'Enter 2–2,000 characters.' });
      return reply(res, 200, { passages: library.search(query, url.searchParams.get('source')) });
    }
    if (req.method === 'POST' && ['/api/ask', '/api/quiz'].includes(url.pathname)) {
      if (req.headers['sec-fetch-site'] === 'cross-site') return reply(res, 403, { error: 'Use the study workspace to send requests.' });
      const input = await readInput(req);
      const field = url.pathname === '/api/ask' ? 'query' : 'text';
      if (typeof input?.[field] !== 'string' || !input[field].trim() || input[field].length > (field === 'query' ? 2000 : 8000)) {
        return reply(res, 400, { error: 'Check the text and try again.' });
      }
      const response = await backend(url.pathname.slice(4), input).catch(() => null);
      if (!response) return reply(res, 503, { error: 'The AI backend is unavailable or timed out. Source search is available separately.' });
      if (!response.ok) return reply(res, response.status >= 500 ? 502 : 400, { error: 'The AI request failed. Check backend configuration and try again.' });
      const result = await response.json();
      if ((result.meta?.errors?.length && !result.raw_main_response) || (field === 'text' && !result.questions?.length)) {
        return reply(res, 502, { error: 'The AI backend did not complete this request. Check the model and retrieval services.' });
      }
      if (result.meta) result.meta = { featureIssues: result.meta.errors?.length || 0 };
      delete result.memory_update;
      delete result.raw_main_response;
      return reply(res, 200, result);
    }
    return reply(res, 404, { error: 'Page not found.' });
  } catch {
    return reply(res, 500, { error: 'The request could not be completed.' });
  }
}).listen(Number(process.env.PORT || 3100), '127.0.0.1', function () {
  console.log('RAG-IS: http://127.0.0.1:' + this.address().port);
});
