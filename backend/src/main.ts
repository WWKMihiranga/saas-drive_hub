/**
 * DriveHub LK API. Applies the database migrations, then serves /api/v1 on drivehub server.port
 * (8080 by default, like the Spring backend).
 */
import { Logger } from '@nestjs/common';
import { loadConfig } from './shared/config/config.js';
import { migrate } from './shared/persistence/migrator.js';
import { createApp } from './app.js';

const config = loadConfig();
const log = new Logger('DriveHub');
await migrate(config.database.url, (m) => log.log(m));
const app = await createApp(config);
await app.listen(config.server.port);
log.log(`drivehub-api (${config.profile} profile) listening on :${config.server.port}`);
