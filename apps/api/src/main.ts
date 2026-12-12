import { createApp, logger } from './bootstrap.js';
import { loadEnv } from './config/env.js';

const env = loadEnv();
const app = await createApp(env);
await app.listen(env.API_PORT);
logger.log(`API listening on http://localhost:${env.API_PORT}/api/v1`);
