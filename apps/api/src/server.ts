import http from 'node:http';
import { buildApp } from './app.js';
import { config } from './config.js';
import { buildContainer } from './container.js';
import { migrate } from './db/migrate.js';
import { attachWs } from './realtime/wsServer.js';
import { startLive } from './sim/live.js';
import { startSimulator } from './sim/simulator.js';

await migrate();
const container = buildContainer();
const server = http.createServer(buildApp({ container }));
attachWs(server, { hub: container.hub });
container.start();
startSimulator('demo', config.tickMs, container.simulator('demo'), { out: container.hub, overBreakMs: config.overBreakMs, inningsBreakMs: config.inningsBreakMs });
await startLive(container);
server.listen(config.port, () => console.log(`api on :${config.port}`));
