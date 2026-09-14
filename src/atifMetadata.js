import { isATIF } from './helpers';

const nonEmptyString = value => typeof value === 'string' ? value.trim() : '';
const tokenCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function readTimestamp(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})?$/.exec(raw);
  if (!match) return null;
  const [, date, time, zone] = match;
  // Unzoned Harbor timestamps describe the recorded clock, not the browser's timezone.
  const milliseconds = Date.parse(zone ? raw : raw + 'Z');
  if (!Number.isFinite(milliseconds)) return null;
  return {
    raw,
    milliseconds,
    zoned: Boolean(zone),
    label: date + ' ' + time + (zone ? ' ' + zone : ''),
  };
}

function formatDuration(milliseconds) {
  if (milliseconds > 0 && milliseconds < 1000) return '<1s';
  const seconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [
    hours ? hours + 'h' : '',
    minutes ? minutes + 'm' : '',
    seconds % 60 + 's',
  ].filter(Boolean).join(' ');
}

/** Each Harbor row measures the interval since the immediately preceding step. */
export function getATIFStepDurations(data) {
  if (!isATIF(data)) return null;
  const timestamps = data.steps.map(step => readTimestamp(step?.timestamp));
  return timestamps.map((current, index) => {
    const previous = timestamps[index - 1];
    if (!current || !previous || current.zoned !== previous.zoned) return null;
    const milliseconds = current.milliseconds - previous.milliseconds;
    if (milliseconds < 0) return null;
    const seconds = milliseconds / 1000;
    if (seconds < 0.01) return '<0.01s';
    if (seconds < 10) return seconds.toFixed(2) + 's';
    if (seconds < 60) return seconds.toFixed(1) + 's';
    return formatDuration(Math.round(seconds) * 1000);
  });
}

/** Read only recorded ATIF metadata; ordinary SFT records have no evaluation summary. */
export function getATIFMetadata(data) {
  if (!isATIF(data)) return null;

  const timestamps = data.steps.map(step => readTimestamp(step?.timestamp)).filter(Boolean);
  const first = timestamps[0];
  const last = timestamps.at(-1);
  let duration = null;
  if (timestamps.length >= 2 && first.zoned === last.zoned && last.milliseconds >= first.milliseconds) {
    duration = formatDuration(last.milliseconds - first.milliseconds);
  }

  return {
    agentName: nonEmptyString(data.agent?.name),
    agentVersion: nonEmptyString(data.agent?.version),
    modelName: nonEmptyString(data.agent?.model_name),
    startedAt: first?.raw ?? null,
    startedLabel: first?.label ?? null,
    duration,
    tokens: {
      prompt: tokenCount(data.final_metrics?.total_prompt_tokens),
      completion: tokenCount(data.final_metrics?.total_completion_tokens),
      cached: tokenCount(data.final_metrics?.total_cached_tokens),
    },
  };
}
