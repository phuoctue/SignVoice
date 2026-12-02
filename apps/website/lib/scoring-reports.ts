import type {CameraAttemptPayload, SignTemplateRef} from './camera-practice-api.ts';

export function scoringReportPayload(attempt: CameraAttemptPayload | undefined, template: SignTemplateRef | null | undefined) {
  const hash = template?.url.match(/^\/sign-media\/tpl\/([a-f0-9]{64})\.json$/)?.[1];
  if (!attempt || (!hash && attempt.outcome !== 'BYPASS')) return null;
  return {entryId: attempt.entryId, templateHash: template?.hash ?? hash ?? null,
    ...(template?.hash ? {templateId:hash} : {}), templateVersion: attempt.templateVersion,
    verdict: attempt.outcome, score: attempt.score, quality: attempt.quality, reasons: attempt.reasons,
    client: 'web' as const, appVersion: process.env.NEXT_PUBLIC_APP_VERSION || '0.0.0'};
}
