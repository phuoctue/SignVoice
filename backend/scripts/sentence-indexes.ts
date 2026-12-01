import mongoose from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {ensureSentenceIndexes} from '../src/services/sentence-indexes.service';

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--apply')) throw new Error('INVALID_INDEX_ARGUMENT');
  // Verification must not cause implicit DDL, even outside Local Atlas mode.
  mongoose.set('autoCreate', false); mongoose.set('autoIndex', false);
  await connectDatabase();
  try {
    await ensureSentenceIndexes({provision: args.includes('--apply')});
    console.log('Sentence indexes verified.');
  } finally {await disconnectDatabase();}
}
main().catch(() => {console.error('Sentence index verification/provisioning failed; connection details hidden.'); process.exitCode = 1;});
