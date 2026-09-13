import { useMemo } from 'react';
import { getATIFMetadata } from '../atifMetadata';
import './ATIFMetadata.css';

const tokenLabels = [
  ['prompt', 'Prompt tokens'],
  ['completion', 'Completion tokens'],
  ['cached', 'Cached tokens'],
];
const numberFormatter = new Intl.NumberFormat('en-US');

const ATIFMetadata = ({ data }) => {
  const metadata = useMemo(() => getATIFMetadata(data), [data]);
  if (!metadata) return null;

  const agent = [metadata.agentName, metadata.agentVersion && 'v' + metadata.agentVersion]
    .filter(Boolean).join(' · ');
  const details = [
    ['Agent', agent],
    ['Model', metadata.modelName],
    ['Started', metadata.startedAt && (
      <time dateTime={metadata.startedAt} title={metadata.startedAt}>{metadata.startedLabel}</time>
    )],
    ['Duration', metadata.duration && (
      <span title="首尾已记录步骤的时间差">{metadata.duration}</span>
    )],
  ].filter(([, value]) => value);
  const hasTokens = Object.values(metadata.tokens).some(value => value !== null);
  if (!details.length && !hasTokens) return null;

  return (
    <section className="atif-metadata" aria-label="ATIF 轨迹信息">
      {details.length > 0 && (
        <dl className="atif-run-details">
          {details.map(([label, value]) => (
            <div className="atif-detail" key={label}>
              <dt>{label}:</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {hasTokens && (
        <dl className="atif-token-stats">
          {tokenLabels.map(([key, label]) => (
            <div className="atif-token-stat" key={key}>
              <dt>{label}</dt>
              <dd title={metadata.tokens[key] === null ? '轨迹未记录此项' : undefined}>
                {metadata.tokens[key] === null ? '—' : numberFormatter.format(metadata.tokens[key])}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
};

export default ATIFMetadata;
