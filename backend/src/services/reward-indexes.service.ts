import {RewardDefinition, RewardGrant, RewardVoucher, RewardEvaluation} from '../models/Reward.model';

export const rewardModels = [RewardDefinition, RewardGrant, RewardVoucher, RewardEvaluation];
/** Startup only reads metadata. Provisioning is an explicit owner operation. */
export async function ensureRewardIndexes(provision = false) {
  for (const model of rewardModels) {
    if (provision) {
      try {await model.createCollection();} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
      await model.createIndexes();
    }
    const indexes = await model.collection.indexes({maxTimeMS: 1000}).catch(() => {throw new Error(`REWARD_INDEXES_NOT_READY:${model.collection.name}`);});
    for (const [key, options] of model.schema.indexes()) {
      if (!indexes.some(index => JSON.stringify(index.key) === JSON.stringify(key) &&
        Boolean(index.unique) === Boolean(options.unique) && Boolean(index.sparse) === Boolean(options.sparse))) {
        throw new Error(`REWARD_INDEXES_NOT_READY:${model.collection.name}`);
      }
    }
  }
}
