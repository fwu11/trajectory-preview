import React, { useMemo, useState } from 'react';
import { ChevronsDown, ChevronsUp } from 'lucide-react';
import clsx from 'clsx';
import Message from './Message';
import PatchViewer from './PatchViewer';
import ToolsInfo from './ToolsInfo';
import ATIFMetadata from './ATIFMetadata';
import { getTrajectoryToolNames, isATIF, messageUsesTool, processMessages, SFT_JSONL_SOURCE } from '../helpers';
import { getATIFStepDurations } from '../atifMetadata';
import './TrajectoryViewer.css';

const TrajectoryViewer = ({
  data,
  title = 'Agent Trajectory',
  showTitle = true,
  variant = 'full',
  containerRef,
  onFocus,
  displayName,
}) => {
  const [expandedMessages, setExpandedMessages] = useState(() => new Set());
  const [selectedTool, setSelectedTool] = useState(null);
  const processedMessages = useMemo(() => {
    if (!data?.messages) return [];
    return processMessages(data.messages);
  }, [data]);

  const toolNames = useMemo(() => getTrajectoryToolNames(data.tools, processedMessages), [data.tools, processedMessages]);
  const matchingTurns = selectedTool === null ? null
    : processedMessages.filter(message => messageUsesTool(message, selectedTool)).length;

  const assistantTurnCount = useMemo(() => {
    return processedMessages.filter(msg => msg.role === 'assistant').length;
  }, [processedMessages]);

  const messagesWithTurns = useMemo(() => {
    let assistantTurnCount = 0;

    return processedMessages.map((msg) => {
      if (msg.role === 'system') {
        return { ...msg, turnIndex: null };
      }

      if (msg.role === 'assistant') {
        assistantTurnCount++;
        return { ...msg, turnIndex: assistantTurnCount };
      }

      if (msg.role === 'user') {
        // User messages share the turn index with the next assistant message
        // If there's already been an assistant message, use the next turn number
        // Otherwise use turn 1
        const nextTurn = assistantTurnCount + 1;
        return { ...msg, turnIndex: nextTurn };
      }

      return msg;
    });
  }, [processedMessages]);

  const patch = data.test_result?.git_patch;
  const showATIFDetails = isATIF(data);
  const stepDurations = useMemo(() => getATIFStepDurations(data), [data]);
  const allExpanded = messagesWithTurns.length > 0
    && messagesWithTurns.every((_, index) => expandedMessages.has(index));
  const toggleMessage = index => {
    setExpandedMessages(previous => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };
  const toggleAllMessages = () => {
    setExpandedMessages(allExpanded ? new Set() : new Set(messagesWithTurns.map((_, index) => index)));
  };

  return (
    <div className={clsx('trajectory-wrapper', `trajectory-wrapper--${variant}`)}>
      <div
        className={clsx('trajectory-scroll', `trajectory-scroll--${variant}`)}
        ref={containerRef}
        tabIndex={0}
        onFocus={onFocus}
      >
        <div className="trajectory-container">
          {messagesWithTurns.length > 0 && (
            <div className="viewer-actions">
              <button type="button" className="viewer-expand-toggle" onClick={toggleAllMessages}
                aria-expanded={allExpanded}
                title={allExpanded ? '折叠当前轨迹的全部消息' : '展开当前轨迹的全部消息'}>
                {allExpanded ? <ChevronsUp size="1rem" aria-hidden="true" />
                  : <ChevronsDown size="1rem" aria-hidden="true" />}
                {allExpanded ? '全部折叠' : '全部展开'}
              </button>
            </div>
          )}
          <div className="viewer-header">
            {showTitle && <h1>{displayName || title}</h1>}
            <div className="meta">
              Instance ID: <span className="id-tag">{data.instance_id}</span>
              {data.tools && data.tools.length > 0 && (
                <>
                  {' · '}
                  <ToolsInfo tools={data.tools} />
                </>
              )}
              {' · '}
              <span className="turn-count">{assistantTurnCount} turns</span>
              {showATIFDetails && data._harborReward !== undefined && (
                <>
                  {' · '}
                  <span
                    className={'harbor-reward harbor-reward--' + (data._harborReward === 1 ? 'pass'
                      : data._harborReward === 0 ? 'fail' : 'neutral')}
                    aria-label="Harbor reward"
                    title={data._harborReward === null ? '当前 run 的 result.json 尚无可用的 reward'
                      : '来自当前 run 的 result.json'}>
                    reward={data._harborReward ?? '未知'}
                  </span>
                </>
              )}
            </div>
            {showATIFDetails && <ATIFMetadata data={data} />}
          </div>

          {toolNames.length > 0 && (
            <div className="tool-filter" role="group" aria-label="按工具筛选 turn">
              <span className="tool-filter__label">工具</span>
              <button type="button" className="tool-filter__option" aria-pressed={selectedTool === null}
                onClick={() => setSelectedTool(null)}>全部</button>
              {toolNames.map(name => (
                <button type="button" className="tool-filter__option" key={name}
                  aria-label={'筛选工具：' + name} title={name}
                  aria-pressed={selectedTool === name} onClick={() => setSelectedTool(name)}>
                  {name}
                </button>
              ))}
              {selectedTool !== null && (
                <span className="tool-filter__summary" role="status">
                  匹配 {matchingTurns} / {assistantTurnCount} 个 turn
                </span>
              )}
            </div>
          )}

          <div className="messages-list">
            {messagesWithTurns.map((msg, index) => (
              <Message key={index} message={msg} showContentIndicators={showATIFDetails}
                showLossMask={data[SFT_JSONL_SOURCE]}
                isExpanded={expandedMessages.has(index)} onToggle={() => toggleMessage(index)}
                dimmed={selectedTool !== null && !messageUsesTool(msg, selectedTool)}
                duration={stepDurations?.[msg._atifStepIndex] ?? null} />
            ))}
          </div>

          <PatchViewer patch={patch} />
        </div>
      </div>
    </div>
  );
};

export default TrajectoryViewer;
