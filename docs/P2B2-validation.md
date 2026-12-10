# P2B2 continuation validation — 2026-12-10

Validated existing implementation `9a5ae4ab` on `feature/i18n-p2b2-review`, including the final disclaimer CSS. No application or backend source changed in this continuation.

- Website `npm test`: **666/666 PASS**, zero skipped; `npm run build` and `npm run typecheck`: **PASS**.
- Website `npm run lint`: **PASS**, zero errors; 54 warnings and 11 informational diagnostics remain.
- `e2e/learning-review-i18n.cjs`: **72/72 PASS** against a production listener on loopback port 3217 with intercepted API fixtures. Nine screens × EN/VI × 390/1440 × light/dark; no horizontal overflow or captured page/i18n errors. All 72 `P2B2-*.png` screenshots regenerated in the external `Image` directory and inspected via eight contact sheets. Disclaimer wraps and follows both themes; Vietnamese word/answer content remains Vietnamese. Desktop screenshots cover the viewport; mobile screenshots cover full pages. The remainder of English Home still has Vietnamese copy as previously reported.
- `e2e/home-degraded-review.cjs`: **PASS**, six queue/retry scenarios with axe and 200% text checks, plus deferred optional cursor rendering.
- `e2e/home-review-card.cjs`: **FAIL** at line 277, expected `/app/tu-dien/on-tap`, received `/app/tu-dien/on-tap/hom-nay`; later scenarios did not execute. The baseline `3975aaec` component already uses `todayReviewRoute.next` and the “Ôn hôm nay” CTA while this old test expects the older route and “Ôn 6 từ” copy. This is a stale pre-existing expectation, left unchanged under the project scope rule. The new matrix separately passes VI Home in all four viewport/theme combinations, but does not replace the unexecuted legacy assertions.
- Logs are external sibling files `P2B2C-{website-test,build,lint,matrix,home,degraded}.log`. Browser checks never use a real API/database. No push/merge; no token telemetry available.

## MeaningEn follow-up

MEANEN1 dictionary and topic-study DTO support does **not** extend to all review endpoints:

- `learning.service.ts` projects `meaningEn` and calls `publicMeaningEn`; the public dictionary service also exposes sanitized metadata.
- `learning-review-queue.service.ts` projects Vietnamese word/topic names, not `definition` or `meaningEn`.
- `learning-mistakes.service.ts:mistakeStages` projects `definition`/`usageExample`, omitting `meaningEn`. Insights reuses `learningMistakes`, so its weak words omit the field too.
- `review-quiz.service.ts` omits `meaningEn` from `Question`, all word selection/question creation paths, recall feedback DTOs and completed result construction. Definitions in feedback/results are taken from persisted question snapshots. The model uses Mixed question/result fields; this does not itself require a schema migration, but implementing English review meanings consistently must change the quiz creation and persisted snapshot flow, including handling older attempts.

Per the dispatch's learning-logic exception, defer this as one separate feature task: carry sanitized metadata through mistakes/insights and review question/result snapshots; update frontend decoders and show only approved English meanings, preserving Vietnamese answers, grading, review scheduling and existing missing/draft fallback labels. Test all quiz creation paths, legacy snapshots, approved/draft/missing metadata, and omission of `updatedBy`. English review meaning display is **not implemented or claimed complete** by P2B2; current screens retain their explicit Vietnamese meaning label and VSL disclaimer.
