import { useMemo } from 'react';
import AnsiToHtml from 'ansi-to-html';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';

// eslint-disable-next-line no-control-regex -- ANSI terminal sequences intentionally match ESC.
const ANSI_RE = /\x1b\[[0-9;]*[mGKHFJ]/;
// eslint-disable-next-line no-control-regex -- Remove terminal private modes such as bracketed paste.
const PRIVATE_MODE_RE = /\x1b\[\?[0-9;]*[a-zA-Z]/g;
const OPTIONS = {
    fg: '#1f2937',
    bg: '#f8fafc',
    newline: true,
    escapeXML: true,
    stream: false,
    // ANSI's default bright foregrounds are unreadable on a light canvas.
    colors: {
        0: '#111827', 1: '#b91c1c', 2: '#166534', 3: '#854d0e',
        4: '#1d4ed8', 5: '#7e22ce', 6: '#0e7490', 7: '#475569',
        8: '#64748b', 9: '#c2410c', 10: '#15803d', 11: '#a16207',
        12: '#2563eb', 13: '#a21caf', 14: '#0369a1', 15: '#334155',
    },
};

export default function OutputBlock({ content }) {
    const { text, html } = useMemo(() => {
        let text = (typeof content === 'string' ? content : JSON.stringify(content ?? '', null, 2))
            .replace(PRIVATE_MODE_RE, '');
        if (ANSI_RE.test(text)) {
            // The converter is stateful: never share one between output blocks.
            return { text, html: new AnsiToHtml(OPTIONS).toHtml(text) };
        }
        try {
            text = JSON.stringify(JSON.parse(text), null, 2);
        } catch {
            // Plain terminal output.
        }
        return { text, html: null };
    }, [content]);

    return html !== null ? (
        <pre className="ansi-output" dangerouslySetInnerHTML={{ __html: html }} />
    ) : (
        <SyntaxHighlighter language="text" style={oneLight}
            customStyle={{ margin: 0, borderRadius: '0.5rem', maxHeight: '400px', overflow: 'auto' }}>
            {text}
        </SyntaxHighlighter>
    );
}
