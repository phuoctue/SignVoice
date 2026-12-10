import { readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const events = ['learning_started', 'lesson_completed', 'review_completed', 'resume_conflict', 'request_failed'];
const flows = ['word', 'sentence', 'sentence_review', 'review', 'practice', 'topic', 'resume', 'other'];
const errors = ['none', 'conflict', 'rate_limited', 'unavailable', 'auth', 'invalid', 'network'];
const fields = ['version', 'platform', 'flow', 'events', 'error', 'retry'];
const ratio = (numerator, denominator) => ({numerator, denominator, rate: denominator ? numerator / denominator : null});

export function summarizeLearningMetrics(rows) {
  if (!Array.isArray(rows) || rows.length > 100000) throw Error('Invalid learning sample input');
  const report = {samples: rows.length, events: Object.fromEntries(events.map(event => [event, 0])), flows: {}, retryRate: ratio(0, 0), failureRate: ratio(0, 0)};
  let retries = 0, failures = 0;
  for (const row of rows) {
    if (!row || Object.keys(row).length !== fields.length || Object.keys(row).some(key => !fields.includes(key)) ||
      row.version !== 1 || !['web', 'flutter'].includes(row.platform) || !flows.includes(row.flow) ||
      !errors.includes(row.error) || typeof row.retry !== 'boolean' || !Array.isArray(row.events) || row.events.length > 3 ||
      row.events.some(event => !events.includes(event)) || new Set(row.events).size !== row.events.length ||
      row.events.includes('request_failed') !== (row.error !== 'none')) throw Error('Invalid learning sample');
    const flow = report.flows[row.flow] ??= {requests: 0, starts: 0, completions: 0, retries: 0, failures: 0};
    flow.requests++;
    if (row.retry) {flow.retries++; retries++;}
    for (const event of row.events) {
      report.events[event]++;
      if (event === 'learning_started') flow.starts++;
      if (event === 'lesson_completed' || event === 'review_completed') flow.completions++;
      if (event === 'request_failed') {flow.failures++; failures++;}
    }
  }
  for (const [name, flow] of Object.entries(report.flows)) {
    flow.completionRate = ['topic', 'resume', 'other'].includes(name) ? null : ratio(flow.completions, flow.starts);
    flow.retryRate = ratio(flow.retries, flow.requests);
    flow.failureRate = ratio(flow.failures, flow.requests);
  }
  report.retryRate = ratio(retries, rows.length);
  report.failureRate = ratio(failures, rows.length);
  return report;
}

export function readLearningSamples(text) {
  if (text.trimStart().startsWith('[')) return JSON.parse(text);
  return text.split(/\r?\n/).filter(line => line.includes('SIGNVOICE_LEARNING '))
    .map(line => JSON.parse(line.slice(line.indexOf('SIGNVOICE_LEARNING ') + 19)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const path = process.argv[2];
    if (!path || statSync(path).size > 10 * 1024 * 1024) throw Error();
    console.log(JSON.stringify(summarizeLearningMetrics(readLearningSamples(readFileSync(path, 'utf8'))), null, 2));
  } catch {
    console.error('Cannot read local learning samples: provide valid JSON snapshot or SIGNVOICE_LEARNING logs (max 10 MiB).');
    process.exitCode = 1;
  }
}
