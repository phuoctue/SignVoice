import {PipelineStage, Types} from 'mongoose';
import {AuthSession, SessionStatus} from '../models/AuthSession.model';
import {User} from '../models/User.model';
import {SessionChain} from '../models/SessionChain.model';
import {authClock} from './auth-clock';
import {loadChainTransition} from './session-chain.service';

const queryBudget = 5000;
// Missing epochs predate logout-all; null or malformed epochs must never be accepted.
const epoch = (path: string) => ({$cond: [{$eq: [{$type: path}, 'missing']}, 0, path]});
const validEpoch = (value: unknown) => ({$and: [{$isNumber: value}, {$gte: [value, 0]},
  {$lte: [value, Number.MAX_SAFE_INTEGER]}, {$eq: [value, {$trunc: value}]}]});

/** Admin display only: authentication still uses fresh linearizable session fences. */
export async function listAdminSessions(search: string, skip: number, limit: number) {
  const transition = await loadChainTransition();
  const now = authClock.now();
  const match: Record<string, unknown> = {status: SessionStatus.ACTIVE, expiresAt: {$gt: now}};
  if (search) {
    if (/^[a-f0-9]{24}$/i.test(search)) match.userId = new Types.ObjectId(search);
    else {
      const user = await User.findOne({email: search.toLowerCase()}).select('_id').maxTimeMS(queryBudget).lean();
      if (!user) return {sessions: [], total: 0};
      match.userId = user._id;
    }
  }
  const chainAllowed = {$and: [
    {$regexMatch: {input: {$cond: [{$eq: [{$type: '$chainId'}, 'string']}, '$chainId', '']},
      regex: /^\S(?:[\s\S]{0,198}\S)?$/}},
    {$eq: ['$_chain.status', 'ACTIVE']},
    {$eq: [{$type: '$_chain.legacyDerived'}, 'bool']},
    validEpoch('$_chain.guardRevision'),
    ...(transition && +now + transition.clockBudgetMs >= +transition.sunsetAt
      ? [{$eq: ['$_chain.legacyDerived', false]}] : []),
  ]};
  const pipeline: PipelineStage[] = [
    {$match: match},
    {$sort: {lastUsedAt: -1, _id: -1}},
    {$lookup: {from: User.collection.name, localField: 'userId', foreignField: '_id',
      pipeline: [{$project: {status: 1, passwordVersion: 1, sessionRevocationEpoch: 1}}], as: '_user'}},
    {$unwind: '$_user'},
    {$match: {$expr: {$and: [
      {$eq: ['$_user.status', 'ACTIVE']},
      {$eq: [epoch('$passwordVersion'), epoch('$_user.passwordVersion')]},
      validEpoch(epoch('$userEpoch')), validEpoch(epoch('$_user.sessionRevocationEpoch')),
      {$eq: [epoch('$userEpoch'), epoch('$_user.sessionRevocationEpoch')]},
    ]}}},
    {$lookup: {from: SessionChain.collection.name, let: {uid: '$userId', cid: {$ifNull: ['$chainId', '']}},
      pipeline: [{$match: {$expr: {$and: [{$eq: ['$userId', '$$uid']}, {$eq: ['$chainId', '$$cid']}]}}}], as: '_chain'}},
    {$unwind: {path: '$_chain', preserveNullAndEmptyArrays: true}},
    {$match: {$expr: transition ? chainAllowed : {$or: [{$eq: [{$type: '$chainId'}, 'missing']}, chainAllowed]}}},
    {$facet: {
      sessions: [{$skip: skip}, {$limit: limit},
        {$project: {_user: 0, _chain: 0, tokenHash: 0, userEpoch: 0, chainId: 0, graceReplay: 0}}],
      count: [{$count: 'total'}],
    }},
  ];
  const [result] = await AuthSession.aggregate<{sessions: Record<string, unknown>[]; count: {total: number}[]}>(pipeline)
    .read('primary').readConcern('majority').option({maxTimeMS: queryBudget});
  const sessions = result?.sessions ?? [];
  await AuthSession.populate(sessions, {path: 'userId', select: 'displayName email role',
    options: {maxTimeMS: queryBudget, lean: true}});
  return {sessions, total: result?.count[0]?.total ?? 0};
}
