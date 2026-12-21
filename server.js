import { closeDb, connectDb } from './config/db.js';
import app from './app.js';

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  await connectDb();

  const server = app.listen(PORT, () => {
    console.log(
      `Group Expense Splitter API listening on http://localhost:${PORT} (${process.env.NODE_ENV || 'development'})`
    );
  });

  const shutdown = (signal) => {
    console.log(`${signal} received. Closing server...`);
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch(async (err) => {
  console.error('Failed to start server:', err.message);
  await closeDb();
  process.exit(1);
});
