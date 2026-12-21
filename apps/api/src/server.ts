import { buildApp } from './app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';

await migrate();
buildApp().listen(config.port, () => console.log(`api on :${config.port}`));
