import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { User, Bot, Settings, ChevronDown, ChevronRight, MessageSquare, Wrench, Lightbulb } from 'lucide-react';
import clsx from 'clsx';
import ToolCall from './ToolCall';
import OutputBlock from './OutputBlock';
import './Message.css';

const Message = ({ message, showContentIndicators = false }) => {
    const isSystem = message.role === 'system';
    const [isExpanded, setIsExpanded] = useState(!isSystem);

    const Icon = message.role === 'user' ? User : (message.role === 'assistant' ? Bot : Settings);
    const hasText = typeof message.content === 'string' && message.content.trim().length > 0;
    const hasReasoning = typeof message.reasoning_content === 'string' && message.reasoning_content.trim().length > 0;
    const toolCount = message.tool_calls?.length || 0;

    return (
        <div className={clsx("message-container", message.role)}>
            <div className={clsx("message-header", { 'message-header--atif': showContentIndicators })} onClick={() => setIsExpanded(!isExpanded)}>
                <div className="role-badge">
                    <Icon size={16} />
                    <span>{message.role}</span>
                    {message.turnIndex !== null && message.turnIndex !== undefined && (
                        <span className="message-index">Turn {message.turnIndex}</span>
                    )}
                </div>
                <div className="message-header-details">
                    {showContentIndicators && (hasText || hasReasoning || toolCount > 0) && (
                        <div className="message-content-types">
                            {hasText && (
                                <span className="message-kind message-kind--text" role="img" aria-label="包含消息文本" title="包含消息文本">
                                    <MessageSquare size={16} aria-hidden="true" />
                                </span>
                            )}
                            {hasReasoning && (
                                <span className="message-kind message-kind--reasoning" role="img" aria-label="包含 Reasoning" title="包含 Reasoning">
                                    <Lightbulb size={16} aria-hidden="true" />
                                </span>
                            )}
                            {toolCount > 0 && (
                                <span className="message-kind message-kind--tools" role="img" aria-label={'工具调用：' + toolCount + ' 次'} title={'工具调用：' + toolCount + ' 次'}>
                                    <Wrench size={16} aria-hidden="true" />
                                    <span>{toolCount}</span>
                                </span>
                            )}
                        </div>
                    )}
                    <div className="expand-icon">
                        {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </div>
                </div>
            </div>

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
