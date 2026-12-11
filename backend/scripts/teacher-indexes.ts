import mongoose from 'mongoose';
import {env} from '../src/config/env';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {ensureTeacherApplicationIndexes} from '../src/services/teacher-indexes.service';

/** Owner-run deployment step: inspect by default; --apply only creates this feature's indexes. */
async function main() {
  await mongoose.connect(env.MONGODB_URI, {autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000});
  try {
    if (process.argv.includes('--apply')) {
      try {await TeacherApplication.createCollection();} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
      await TeacherApplication.createIndexes();
    }
    await ensureTeacherApplicationIndexes();
    console.log('Teacher application ownership index ready.');
  } finally {await mongoose.disconnect();}
}
main().catch(() => {console.error('Teacher application indexes not ready; inspect the target and run with --apply after review.'); process.exitCode = 1;});
