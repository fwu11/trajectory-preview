import React from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { User, Bot, Settings, ChevronDown, ChevronRight, MessageSquare, Wrench, Lightbulb } from 'lucide-react';
import clsx from 'clsx';
import ToolCall from './ToolCall';
import OutputBlock from './OutputBlock';
import './Message.css';

const Message = ({ message, showContentIndicators = false, showLossMask = false, duration = null, isExpanded = false, onToggle, dimmed = false }) => {
    const Icon = message.role === 'user' ? User : (message.role === 'assistant' ? Bot : Settings);
    const hasText = typeof message.content === 'string' && message.content.trim().length > 0;
    const hasReasoning = typeof message.reasoning_content === 'string' && message.reasoning_content.trim().length > 0;
    const toolCount = message.tool_calls?.length || 0;
    const hasLossMask = showLossMask && message.role === 'assistant'
        && (message.loss_mask === 0 || message.loss_mask === 1);
    const previewSource = hasText ? message.content : hasReasoning ? message.reasoning_content : '';
    const compactPreview = previewSource.replace(/\s+/g, ' ').trim();
    const preview = compactPreview.length > 240 ? compactPreview.slice(0, 240).trimEnd() + '…' : compactPreview;

    return (
        <div className={clsx("message-container", message.role, { 'message-container--dimmed': dimmed })}>
            <button type="button" className="message-header" aria-expanded={isExpanded}
                onClick={onToggle}>
                <span className="role-badge">
                    <Icon size="1rem" />
                    <span>{message.role}</span>
                    {message.turnIndex !== null && message.turnIndex !== undefined && (
                        <span className="message-turn">
                            <span className="message-index">Turn {message.turnIndex}</span>
                            {hasLossMask && (
                                <span className="message-loss-mask" data-loss-mask={message.loss_mask}>
                                    loss mask={message.loss_mask}
                                </span>
                            )}
                        </span>
                    )}
                </span>
                {!isExpanded && preview && <span className="message-preview">{preview}</span>}
                <span className="message-header-details">
                    {showContentIndicators && (hasText || hasReasoning || toolCount > 0) && (
                        <span className="message-content-types">
                            {hasText && (
                                <span className="message-kind message-kind--text" role="img" aria-label="包含消息文本" title="包含消息文本">
                                    <MessageSquare size="1rem" aria-hidden="true" />
                                </span>
                            )}
                            {hasReasoning && (
                                <span className="message-kind message-kind--reasoning" role="img" aria-label="包含 Reasoning" title="包含 Reasoning">
                                    <Lightbulb size="1rem" aria-hidden="true" />
                                </span>
                            )}
                            {toolCount > 0 && (
                                <span className="message-kind message-kind--tools" role="img" aria-label={'工具调用：' + toolCount + ' 次'} title={'工具调用：' + toolCount + ' 次'}>
                                    <Wrench size="1rem" aria-hidden="true" />
                                    <span>{toolCount}</span>
                                </span>
                            )}
                        </span>
                    )}
                    {duration !== null && (
                        <span className="message-duration" aria-label={'本轮耗时：' + duration}
                            title="与前一个 step 的时间戳之差">{duration}</span>
                    )}
                    <span className="expand-icon">
                        {isExpanded ? <ChevronDown size="1rem" /> : <ChevronRight size="1rem" />}
                    </span>
                </span>
            </button>

            {isExpanded && (
                <div className="message-content">
                    {message.content && (
                        <div className="markdown-body">
                            <ReactMarkdown
                                components={{
                                    code({ inline, className, children, ...props }) {
                                        const match = /language-(\w+)/.exec(className || '')
                                        return !inline && match ? (
                                            <SyntaxHighlighter
                                                style={oneLight}
                                                language={match[1]}
                                                PreTag="div"
                                                {...props}
                                            >
                                                {String(children).replace(/\n$/, '')}
                                            </SyntaxHighlighter>
                                        ) : (
                                            <code className={className} {...props}>
                                                {children}
                                            </code>
                                        )
                                    }
                                }}
                            >
                                {message.content}
                            </ReactMarkdown>
                        </div>
                    )}

                    {message.reasoning_content && (
                        <div className="reasoning-block">
                            <div className="reasoning-label">Reasoning</div>
                            <div className="reasoning-text">{message.reasoning_content}</div>
                        </div>
                    )}

                    {message.tool_calls && message.tool_calls.map((tc) => (
                        <ToolCall key={tc.id} toolCall={tc} />
                    ))}
                    {message.observations?.map((content, index) => (
                        <div className="observation-block" key={index}>
                            <div className="label">Observation</div>
                            <OutputBlock content={content} />
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default Message;
