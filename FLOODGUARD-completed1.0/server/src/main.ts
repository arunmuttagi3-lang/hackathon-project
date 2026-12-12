import 'dotenv/config';
import { app } from './index.js';
import { loadStore } from './store.js';

await loadStore();
const port = Number(process.env.PORT || 4317);
const host = process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, () => {
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  console.log(`FloodGuard API ready on http://${host}:${actualPort} · local demo mode`);
});
