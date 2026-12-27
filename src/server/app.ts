import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { specsRouter } from './routes/specs.js';
import { categoriesRouter } from './routes/categories.js';
import { dataRouter } from './routes/data.js';
import { graphRouter } from './routes/graph.js';
import { generatorsRouter, generateRouter } from './routes/generators.js';
import { searchRouter } from './routes/search.js';
import { componentsRouter } from './routes/components.js';
import { validationRouter } from './routes/validation.js';
import { schemaRouter } from './routes/schema.js';
import { guideRouter } from './routes/guide.js';
import { drawingsRouter } from './routes/drawings.js';
import { lintRouter } from './routes/lint.js';
import { renameRouter, refsRouter } from './routes/rename.js';
import { startWatcher } from './watcher.js';

export interface ServerOptions {
  specsDir: string;
  port: number;
  /** Address to listen on. Default: 127.0.0.1 (this machine only — the API has no authentication) */
  host?: string;
}

export interface SpecifianServer {
  server: http.Server;
  close: () => void;
}

export function createServer(options: ServerOptions): SpecifianServer {
  const { specsDir } = options;

  const app = express();
  app.use(express.json());

  // API routes — exact paths before wildcards
  app.use('/api/specs', specsRouter(specsDir));
  app.use('/api/categories', categoriesRouter(specsDir));
  app.use('/api/data', dataRouter(specsDir));
  app.use('/api/graph', graphRouter(specsDir));
  app.use('/api/generators', generatorsRouter(specsDir));
  app.use('/api/generate', generateRouter(specsDir));
  app.use('/api/search', searchRouter(specsDir));
  app.use('/api/components', componentsRouter(specsDir));
  app.use('/api/validation', validationRouter(specsDir));
  app.use('/api/schema', schemaRouter(specsDir));
  app.use('/api/guide', guideRouter(specsDir));
  app.use('/api/drawings', drawingsRouter(specsDir));
  app.use('/api/lint', lintRouter(specsDir));
  app.use('/api/rename', renameRouter(specsDir));
  app.use('/api/refs', refsRouter(specsDir));

  // Static client
  // Compiled dist layout: dist/cli/index.js -> dist/client (sibling of cli/)
  const clientDir = fileURLToPath(new URL('../client', import.meta.url));
  const indexHtml = path.join(clientDir, 'index.html');
  const clientExists = fs.existsSync(clientDir);

  if (clientExists) {
    app.use(express.static(clientDir));
  }

  // SPA fallback (and 503 when no build)
  app.get(/^(?!\/api|\/ws).*/, (_req, res) => {
    if (fs.existsSync(indexHtml)) {
      res.sendFile(indexHtml);
    } else {
      res
        .status(503)
        .send(
          'Client build not found. Please run npm run build.',
        );
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const stopWatcher = startWatcher(specsDir, wss);

  const close = () => {
    stopWatcher();
    wss.close();
    server.close();
  };

  return { server, close };
}

export function startServer(options: ServerOptions): Promise<SpecifianServer> {
  return new Promise((resolve, reject) => {
    let srv: SpecifianServer;
    try {
      srv = createServer(options);
    } catch (err) {
      reject(err);
      return;
    }
    srv.server.listen(options.port, options.host ?? '127.0.0.1', () => {
      resolve(srv);
    });
    srv.server.on('error', reject);
  });
}
