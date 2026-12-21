import { buildApp } from './app.js';
import { config } from './config.js';
import { buildContainer } from './container.js';
import { migrate } from './db/migrate.js';
import { startSimulator } from './sim/simulator.js';

await migrate();
const container = buildContainer();
startSimulator('demo', config.tickMs, container.simulator('demo'));
buildApp({ container }).listen(config.port, () => console.log(`api on :${config.port}`));
