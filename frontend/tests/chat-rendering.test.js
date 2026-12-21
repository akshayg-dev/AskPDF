import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownMessage } from '../src/components/chat/MarkdownMessage.js';
import { formatConversationTimestamp, formatRelativeDate, getConversationActivityTimestamp } from '../src/utils/format.js';
import { uniqueDisplayedCitations } from '../src/utils/citation-display.js';

test('conversation timestamps include local time and compact relative day labels', () => {
  const now = new Date(2026, 11, 21, 18, 10);
  assert.match(formatConversationTimestamp(new Date(2026, 11, 21, 17, 42), now), /^Today \u00b7 /);
  assert.match(formatConversationTimestamp(new Date(2026, 11, 20, 9, 15), now), /^Yesterday \u00b7 /);
  assert.match(formatConversationTimestamp(new Date(2026, 11, 19, 19, 30), now), /^19 Dec \u00b7 /);
  assert.equal(formatConversationTimestamp(undefined, now), '');
});

test('local calendar boundaries classify messages consistently even less than 24 hours apart', () => {
  const now = new Date(2026, 11, 21, 0, 5);
  const messageTime = new Date(2026, 11, 20, 23, 59);
  assert.equal(formatRelativeDate(messageTime, now), 'Yesterday');
  assert.match(formatConversationTimestamp(messageTime, now), /^Yesterday \u00b7 /);
  assert.match(formatConversationTimestamp(new Date(2026, 11, 21, 0, 1), now), /^Today \u00b7 /);
});

test('sidebar activity uses persisted lastMessageAt and only falls back to creation time', () => {
  const now = new Date(2026, 11, 21, 18, 10);
  const conversation = {
    createdAt: new Date(2026, 11, 19, 10, 0),
    lastMessageAt: new Date(2026, 11, 20, 20, 30),
    updatedAt: new Date(2026, 11, 21, 9, 0),
  };
  assert.equal(getConversationActivityTimestamp(conversation), conversation.lastMessageAt);
  assert.match(formatConversationTimestamp(getConversationActivityTimestamp(conversation), now), /^Yesterday \u00b7 /);
  assert.equal(getConversationActivityTimestamp({ createdAt: conversation.createdAt }), conversation.createdAt);
  assert.equal(getConversationActivityTimestamp({}), '');
});

test('assistant markdown renders headings, formatting, lists, code, tables and paragraphs safely', () => {
  const source = '# Heading\n\nA **bold** and *italic* paragraph with `code`.\n\n- one\n- two\n\n```js\nconst answer = 42;\n```\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n<script>alert(1)</script>';
  const html = renderToStaticMarkup(React.createElement(MarkdownMessage, { content: source }));
  assert.match(html, /<h1>Heading<\/h1>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<ul>/);
  assert.match(html, /<pre><code class="language-js">/);
  assert.match(html, /<table>/);
  assert.match(html, /<p>/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});

test('source display deduplicates the same document section and preserves distinct cited excerpts', () => {
  const citations = [
    { sourceIndex: 0, documentId: 'doc-1', documentName: 'guide.pdf', chunkIndex: 2, excerpt: 'Supported claim from section three.' },
    { sourceIndex: 1, documentId: 'doc-1', documentName: 'guide.pdf', chunkIndex: 2, excerpt: 'A duplicate chunk for section three.' },
    { sourceIndex: 4, documentId: 'doc-1', documentName: 'guide.pdf', chunkIndex: 4, excerpt: 'Another relevant claim from section five.' },
    { sourceIndex: 2, documentId: 'doc-2', documentName: 'policy.pdf', chunkIndex: 2, excerpt: 'A distinct document source.' },
  ];
  const displayed = uniqueDisplayedCitations(citations);
  assert.deepEqual(displayed.map(({ documentId, documentName, chunkIndex }) => ({ documentId, documentName, chunkIndex })), [citations[0], citations[2], citations[3]].map(({ documentId, documentName, chunkIndex }) => ({ documentId, documentName, chunkIndex })));
  assert.equal(displayed[0].excerpt, `${citations[0].excerpt}\n\n${citations[1].excerpt}`);
  assert.deepEqual(displayed.map(({ sourceIndices }) => sourceIndices), [[1, 2], [5], [3]]);
  assert.equal(displayed.find((source) => source.sourceIndices.includes(5)).documentName, 'guide.pdf');
  assert.equal(displayed.find((source) => source.sourceIndices.includes(3)).documentName, 'policy.pdf');
});
