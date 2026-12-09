// Owner-approved publication policy; expert review is disclosed separately in the learner DTO.
export const sentencePublicationFilter = {
  status: 'PUBLISHED',
  reviewStatus: {$in: ['OWNER_APPROVED', 'NEEDS_EXPERT_REVIEW']},
  license: {$in: ['MIT', 'THIRD_PARTY_UNCLEARED', 'OWNER_RECORDED']},
  videoUrl: {$type: 'string' as const, $regex: /\S/},
};
