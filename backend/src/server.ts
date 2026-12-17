import { Error as MongooseError, mongo } from 'mongoose';

import { createApp } from './app';
import { env, validateEnv, validateNextProxyConfig } from './config/env';
import { connectDatabase, disconnectDatabase } from './config/database';
import {startNotificationDelivery} from './services/notification.service';
import {initializeRewards, startRewardsJob} from './services/rewards.service';
import {ensureLearningIndexes} from './services/learning-indexes.service';
import {ensureSentenceIndexes} from './services/sentence-indexes.service';
import {loadChainTransition} from './services/session-chain.service';
import {startGuestLedgerExporter} from './services/guest-ledger.service';
import {startGuestCleanup} from './services/guest-cleanup.service';
import { warmNextDocuments } from './next-document-warmup';
import {startAccountDeletionJob} from './services/account-deletion-request.service';
import {ensureTeacherApplicationIndexes} from './services/teacher-indexes.service';
import {ensureClassroomIndexes} from './services/class-indexes.service';
import {startClassroomJob} from './services/class-lifecycle.service';
import {ensureCollectionTeachingIndexes} from './services/collection-teaching-indexes.service';
import {closeRealtime} from './services/realtime.service';
import {ensureRealtimeCollections, realtimeBus} from './services/realtime-bus.service';
import {closePresentationStreams} from './services/presentation-live.service';
import {initializeThemes} from './services/theme-seed.service';

/**
 * Start the server
 */
async function startServer(): Promise<void> {
  process.on('unhandledRejection', (error: unknown) => {
    console.error('❌ Unhandled rejection:', error instanceof Error ? error.name : 'UnknownError');
    process.exit(1);
  });

  try {
    // Validate environment variables
    console.log('🔍 Validating environment variables...');
    validateEnv();
    console.log('✅ Environment variables validated');

    // Connect to database
    console.log('🔌 Connecting to MongoDB...');
    await connectDatabase();
    await initializeThemes();
    await ensureTeacherApplicationIndexes({provision: true});
    await ensureClassroomIndexes({provision: true});
    await ensureCollectionTeachingIndexes({provision: true});
    await ensureRealtimeCollections();
    await realtimeBus.start();
    await loadChainTransition();
    if (!env.isLocalAtlas) await ensureLearningIndexes();
    await ensureSentenceIndexes({provision: !env.isLocalAtlas && !env.isProduction});
    await initializeRewards();
    const stopAccountDeletions = await startAccountDeletionJob();
    const stopClassrooms = await startClassroomJob();

    // Create Express app
    const app = await createApp();

    // Warm anonymous entry shells before ingress; public dictionary data needs the API listener.
    const nextTarget = env.isProduction ? validateNextProxyConfig() : undefined;
    if (nextTarget) await warmNextDocuments(nextTarget);

    // Start HTTP server
    const server = app.listen(env.PORT, env.LISTEN_HOST, () => {
      console.log('');
      console.log('🚀 SignVoice Backend API');
      console.log(`   Environment: ${env.NODE_ENV}`);
      console.log(`   Server: http://localhost:${env.PORT}`);
      console.log(`   Health: http://localhost:${env.PORT}/health/live`);
      console.log('');
      console.log('✅ Server is running');
      console.log('');
    });
    app.locals.attachAiUpgrade?.(server);
    const jobs = env.isProduction ? {
      stopNotifications: startNotificationDelivery(),
      stopRewards: startRewardsJob(),
      guestLedger: await startGuestLedgerExporter(),
      guestCleanup: startGuestCleanup(),
    } : undefined;

    // Graceful shutdown
    let shuttingDown = false;
    const shutdown = async (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      jobs?.stopNotifications();
      jobs?.stopRewards();
      console.log(`\n⚠️  ${signal} received, shutting down gracefully...`);
      
      const timeout = setTimeout(() => {
        console.error('❌ Forced shutdown after timeout');
        process.exit(1);
      }, 10000);
      server.close(async () => {
        console.log('✅ HTTP server closed');
        
        try {
          await realtimeBus.stop();
          await jobs?.guestCleanup.stop();
          await jobs?.guestLedger.stop();
          await stopAccountDeletions();
          await stopClassrooms();
          await disconnectDatabase();
          clearTimeout(timeout);
          console.log('✅ Database disconnected');
          process.exit(0);
        } catch (error) {
          clearTimeout(timeout);
          console.error('❌ Error during shutdown:', error instanceof Error ? error.name : 'UnknownError');
          process.exit(1);
        }
      });
      closePresentationStreams();
      closeRealtime();
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

  } catch (error) {
    const redact = env.isLocalAtlas || error instanceof mongo.MongoError || error instanceof MongooseError;
    console.error('❌ Failed to start server:', redact && error instanceof Error ? error.name : error);
    process.exit(1);
  }
}

// Start server if this file is run directly
if (require.main === module) {
  startServer();
}

export { startServer };
