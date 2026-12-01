import mongoose, {Connection, Model} from 'mongoose';
import {SentenceUnit} from '../models/SentenceUnit.model';
import {SentenceProgress, SentenceExercise} from '../models/SentenceProgress.model';

/** Explicit DDL is opt-in; Atlas startup only verifies and never repairs or drops an index. */
export async function ensureSentenceIndexes({connection = mongoose.connection, provision = false}: {connection?: Connection; provision?: boolean} = {}) {
  for (const source of [SentenceUnit, SentenceProgress, SentenceExercise]) {
    const model: Model<unknown> = connection.models[source.modelName] ?? connection.model(source.modelName, source.schema.clone());
    if (provision) {
      try {await model.createCollection();} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
      await model.createIndexes();
    }
    let indexes;
    try {indexes = await model.collection.indexes();} catch {throw new Error(`SENTENCE_INDEXES_NOT_READY:${model.collection.name}`);}
    for (const [key, options] of source.schema.indexes()) {
      const found = indexes.some(index => JSON.stringify(index.key) === JSON.stringify(key) &&
        Boolean(index.unique) === Boolean(options.unique) && Boolean(index.sparse) === Boolean(options.sparse) &&
        index.expireAfterSeconds === options.expireAfterSeconds &&
        JSON.stringify(index.partialFilterExpression) === JSON.stringify(options.partialFilterExpression));
      if (!found) throw new Error(`SENTENCE_INDEXES_NOT_READY:${model.collection.name}`);
    }
  }
}
