'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const config = require('./config');
const { query, close, describeDbError } = require('./db');
const authRoutes = require('./routes/auth');
const { InvalidDescriptorError } = require('./lib/face');

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.corsOrigin, credentials: true }));
// 20 descriptors of 128 floats is a few hundred KB at most
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({ ok: true, database: config.db.database });
  } catch (error) {
    res.status(503).json({ ok: false, error: describeDbError(error) });
  }
});

app.use('/api/auth', authRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// eslint-disable-next-line no-unused-vars -- Express needs the 4-arg signature
app.use((error, req, res, next) => {
  if (error instanceof InvalidDescriptorError) {
    return res.status(400).json({ error: error.message });
  }
  if (error && error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON body.' });
  }
  if (error && error.code && String(error.code).startsWith('ER_')) {
    console.error('[db]', error.code, error.message);
    return res.status(503).json({ error: describeDbError(error) });
  }

  console.error('[error]', error);
  return res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  // fail loudly at boot rather than on the first request
  await query('SELECT 1');
  console.log(`connected to mysql://${config.db.host}:${config.db.port}/${config.db.database}`);

  const server = app.listen(config.port, () => {
    console.log(`face-auth API listening on http://localhost:${config.port}`);
    console.log(`match threshold ${config.face.matchThreshold}, CORS origin ${config.corsOrigin}`);
  });

  const shutdown = () => {
    server.close(() => close().then(() => process.exit(0)));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((error) => {
  console.error('\nCould not start:', describeDbError(error));
  process.exit(1);
});
