import {afterEach, expect, it, vi} from 'vitest';
import {env} from '../src/config/env';
import {RewardDefinition} from '../src/models/Reward.model';
import {initializeRewards} from '../src/services/rewards.service';

vi.mock('../src/services/reward-indexes.service', () => ({ensureRewardIndexes: vi.fn()}));
const wasProduction = env.isProduction;
const oldSeed = process.env.PRODUCTION_REWARD_SEED;
afterEach(() => {
  env.isProduction = wasProduction;
  if (oldSeed === undefined) delete process.env.PRODUCTION_REWARD_SEED; else process.env.PRODUCTION_REWARD_SEED = oldSeed;
  vi.restoreAllMocks();
});
it('production does not archive or rewrite an existing reward catalog on boot by default', async () => {
  env.isProduction = true;
  delete process.env.PRODUCTION_REWARD_SEED;
  const many = vi.spyOn(RewardDefinition, 'updateMany').mockResolvedValue({} as never);
  const one = vi.spyOn(RewardDefinition, 'updateOne').mockResolvedValue({} as never);
  await initializeRewards();
  expect(many).not.toHaveBeenCalled();
  expect(one).not.toHaveBeenCalled();
});
it('an explicit production seed opt-in retains the existing catalog upgrade', async () => {
  env.isProduction = true;
  process.env.PRODUCTION_REWARD_SEED = 'true';
  const many = vi.spyOn(RewardDefinition, 'updateMany').mockResolvedValue({} as never);
  vi.spyOn(RewardDefinition, 'updateOne').mockResolvedValue({} as never);
  await initializeRewards();
  expect(many).toHaveBeenCalledWith({kind: 'GOAL', archivedAt: null}, {$set: {active: false, archivedAt: expect.any(Date)}});
});
