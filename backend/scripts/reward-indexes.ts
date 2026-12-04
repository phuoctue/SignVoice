import mongoose from 'mongoose';
import {env} from '../src/config/env';
import {ensureRewardIndexes} from '../src/services/reward-indexes.service';

async function main() {
  await mongoose.connect(env.MONGODB_URI, {autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000});
  try {
    await ensureRewardIndexes(process.argv.includes('--apply'));
    console.log('Reward indexes verified; no indexes dropped.');
  } finally {await mongoose.disconnect();}
}
main().catch(() => {console.error('Reward indexes unavailable; owner provisioning required.'); process.exitCode = 1;});
