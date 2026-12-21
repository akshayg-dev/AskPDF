import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export function MarkdownMessage({ content = '' }) {
  return React.createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], children: content });
}
