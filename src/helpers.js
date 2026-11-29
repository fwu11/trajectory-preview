/** ATIF v1.5–v1.8 trajectories share this envelope. */
export function isATIF(data) {
    return data !== null && typeof data === 'object'
        && typeof data.schema_version === 'string'
        && data.schema_version.startsWith('ATIF-')
        && Array.isArray(data.steps);
}

function atifText(content) {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
        return content.filter(part => part?.type === 'text')
            .map(part => part.text || '').join('\n');
    }
    return content == null ? '' : JSON.stringify(content);
}

/** Adapt ATIF to the existing viewer without losing unassociated feedback. */
export function normalizeATIF(data) {
    const messages = [];
    data.steps.forEach((step, stepIndex) => {
        if (!step || typeof step !== 'object') {
            throw new Error('Invalid ATIF step ' + (stepIndex + 1) + '.');
        }
        const role = step.source === 'agent' ? 'assistant'
            : step.source === 'system' ? 'system' : 'user';
        const message = { role, content: atifText(step.message), _atifStepIndex: stepIndex };
        if (step.reasoning_content) message.reasoning_content = step.reasoning_content;

        // Call IDs are scoped to a step in ATIF, but the viewer indexes them globally.
        const calls = new Map();
        if (role === 'assistant' && step.tool_calls?.length) {
            message.tool_calls = step.tool_calls.map((call, callIndex) => {
                const id = 'atif:' + stepIndex + ':' + callIndex;
                if (call.tool_call_id != null) calls.set(call.tool_call_id, id);
                return {
                    id,
                    type: 'function',
                    function: {
                        name: call.function_name,
                        arguments: typeof call.arguments === 'string'
                            ? call.arguments : JSON.stringify(call.arguments ?? {}),
                    },
                };
            });
        }

        const outputs = new Map();
        for (const result of step.observation?.results ?? []) {
            const content = atifText(result.content);
            const id = result.source_call_id == null ? undefined : calls.get(result.source_call_id);
            if (id) {
                if (!outputs.has(id)) outputs.set(id, []);
                outputs.get(id).push(content);
            } else {
                // These remain on the original message, so they do not add agent turns.
                (message.observations ??= []).push(content);
            }
        }
        messages.push(message);
        for (const [id, contents] of outputs) {
            messages.push({ role: 'tool', tool_call_id: id, content: contents.join('\n\n') });
        }
    });

    return {
        ...data,
        instance_id: data.session_id || data.trajectory_id || data.instance_id || '',
        tools: Array.isArray(data.agent?.tool_definitions) ? data.agent.tool_definitions : [],
        messages,
        _atif: true,
    };
}

export function getToolName(tool) {
    return [tool?.function?.name, tool?.name]
        .find(name => typeof name === 'string' && name.trim())?.trim() || '';
}

/** Include declared tools, plus calls from trajectories with incomplete definitions. */
export function getTrajectoryToolNames(tools, messages) {
    const names = new Set();
    const addTool = tool => {
        const name = getToolName(tool);
        if (name) names.add(name);
    };
    if (Array.isArray(tools)) tools.forEach(addTool);
    for (const message of messages) {
        if (message.role === 'assistant' && Array.isArray(message.tool_calls)) {
            message.tool_calls.forEach(addTool);
        }
    }
    return [...names];
}

export function messageUsesTool(message, toolName) {
    return message.role === 'assistant' && Array.isArray(message.tool_calls)
        && message.tool_calls.some(call => getToolName(call) === toolName);
}

export function processMessages(messages) {
    const toolOutputs = new Map();

    // Index tool outputs by tool_call_id
    messages.forEach(msg => {
        if (msg.role === 'tool') {
            toolOutputs.set(msg.tool_call_id, msg);
        }
    });

    // Build processed list
    const processed = [];
    messages.forEach(msg => {
        // We skip independent tool messages as they are attached to the assistant message
        if (msg.role === 'tool') return;

        if (msg.role === 'assistant' && msg.tool_calls) {
            // Clone message to avoid mutation
            const newMsg = { ...msg };
            newMsg.tool_calls = newMsg.tool_calls.map(tc => ({
                ...tc,
                output: toolOutputs.get(tc.id)
            }));
            processed.push(newMsg);
        } else {
            processed.push(msg);
        }
    });

    return processed;
}

/**
 * Parse JSONL content into an array of trajectory objects.
 * Each line should be a complete JSON object.
 * @param {string} content - The JSONL file content
 * @returns {Array} Array of parsed trajectory objects
 */
export function parseJSONL(content) {
    const lines = content.split('\n').filter(line => line.trim());
    const trajectories = [];

    for (let i = 0; i < lines.length; i++) {
        try {
            const parsed = JSON.parse(lines[i]);
            trajectories.push(parsed);
        } catch (err) {
            throw new Error(`Failed to parse line ${i + 1}: ${err.message}`);
        }
    }

    return trajectories;
}

/**
 * Detect if content is JSONL (multiple lines with JSON objects)
 * or single JSON object.
 * @param {string} content - File content
 * @returns {boolean} true if JSONL, false if single JSON
 */
export function isJSONL(content) {
    const trimmed = content.trim();
    const lines = trimmed.split('\n').filter(line => line.trim());

    // Single line or starts with { and ends with } = likely single JSON
    if (lines.length === 1) {
        return false;
    }

    // Multiple lines where each starts with { = likely JSONL
    return lines.every(line => line.trim().startsWith('{'));
}

export const SFT_JSONL_SOURCE = Symbol('SFT JSONL source');

/**
 * Parse either a single trajectory JSON object or a JSONL collection.
 * @param {string} content - File content
 * @param {string} fileName - Source file name or path
 * @returns {Array} Parsed trajectory objects
 */
export function parseTrajectoryContent(content, fileName = '') {
    if (!content.trim()) return [];
    let trajectories;
    try {
        trajectories = [JSON.parse(content.trim())];
    } catch (error) {
        if (!isJSONL(content)) throw error;
        trajectories = parseJSONL(content);
    }
    const fromJSONL = /\.jsonl$/i.test(fileName);
    return trajectories.map((trajectory, index) => {
        if (isATIF(trajectory)) return normalizeATIF(trajectory);
        if (trajectory && Array.isArray(trajectory.messages)) {
            return fromJSONL ? { ...trajectory, [SFT_JSONL_SOURCE]: true } : trajectory;
        }
        throw new Error('Trajectory ' + (index + 1) + ' must contain messages or ATIF steps.');
    });
}
