import { Logger } from '@nestjs/common';
import pg from 'pg';
import { readConfig } from './config';
import { createApp } from './create-app';
import { migrate } from './migrations';

const config = readConfig(process.env);
const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
const applied = await migrate(pool);
const log = new Logger('meja');
log.log(applied.length > 0 ? `Applied migrations: ${applied.join(', ')}` : 'Schema up to date.');

const app = await createApp({ pool, corsOrigins: config.corsOrigins });
app.enableShutdownHooks();
await app.listen(config.port);
log.log(`meja API on port ${config.port}`);

// Close the pool after Nest has stopped taking requests.
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.once(signal, () => {
    void app.close().then(() => pool.end());
  });
