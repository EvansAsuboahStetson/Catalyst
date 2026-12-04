import { startMatchingQueue } from '../../apps/api/src/check-in/matching-queue.js';
import { createFoundationServer } from '../../dist/apps/api/src/server.js';
import { assertDatabaseBinding } from '../../packages/database/src/connection.js';
import { openDemoDatabase } from './demo-database.js';

const fixture = await openDemoDatabase(3032);
try {
  const server = await createFoundationServer(fixture.config,
    () => assertDatabaseBinding(fixture.database, fixture.config, true), fixture.database);
  await server.app.listen(fixture.config.port, '127.0.0.1');
  const stopMatching = await startMatchingQueue(fixture.database, () => console.error('Matching queue error'));
  const shutdown = async () => {
    await stopMatching();
    await server.close();
    await fixture.close();
  };
  process.once('SIGTERM', () => void shutdown());
  process.once('SIGINT', () => void shutdown());
} catch (error) {
  await fixture.close();
  throw error;
}
