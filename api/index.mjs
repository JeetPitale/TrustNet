import { createApp } from '../backend/dist/index.js';

const app = createApp();

export default function handler(req, res) {
  const url = new URL(req.url || '/', 'https://trustnet.local');
  const rewritten = url.searchParams.get('__path');
  if (rewritten) {
    url.searchParams.delete('__path');
    const qs = url.searchParams.toString();
    req.url = rewritten + (qs ? `?${qs}` : '');
  }
  return app(req, res);
}
