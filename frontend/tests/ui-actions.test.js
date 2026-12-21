import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AssistantMark } from '../src/components/chat/AssistantMark.js';

test('AskPDF logo is a scalable, accessible document-search SVG at small sizes', () => {
  for (const size of [16, 18, 24, 32]) {
    const markup = renderToStaticMarkup(React.createElement(AssistantMark, { size }));
    assert.match(markup, /viewBox="0 0 24 24"/);
    assert.match(markup, new RegExp(`width="${size}"`));
    assert.match(markup, /preserveAspectRatio="xMidYMid meet"/);
    assert.match(markup, /aria-hidden="true"/);
    assert.match(markup, /<circle/);
    assert.match(markup, /M13\.35 2\.65v4\.4h4\.2/);
    assert.match(markup, /m17\.45 17\.55 3\.15 3\.15/);
  }
});

test('the AskPDF document-search identity is shared across assistant and brand locations', async () => {
  const files = [
    '../src/pages/ChatPage.jsx', '../src/components/layout/AppShell.jsx',
    '../src/pages/LoginPage.jsx', '../src/pages/RegisterPage.jsx',
  ];
  const sources = await Promise.all(files.map((file) => readFile(new URL(file, import.meta.url), 'utf8')));
  assert.match(sources[0], /<AssistantMark size=\{16\} \/>/);
  assert.match(sources[0], /<AssistantMark size=\{24\} \/>/);
  for (const source of sources) assert.match(source, /AssistantMark/);
  const favicon = await readFile(new URL('../public/askpdf-mark.svg', import.meta.url), 'utf8');
  assert.match(favicon, /<circle/);
  assert.match(favicon, /stroke="#fff"/);
});

test('chat and document actions use accessible pin, edit and trash icons', async () => {
  const conversations = await readFile(new URL('../src/components/chat/ConversationList.jsx', import.meta.url), 'utf8');
  const documents = await readFile(new URL('../src/components/documents/DocumentList.jsx', import.meta.url), 'utf8');
  const status = await readFile(new URL('../src/components/ui/StatusBadge.jsx', import.meta.url), 'utf8');
  for (const name of ['pin', 'edit', 'trash']) assert.match(conversations, new RegExp(`Icon name="${name}"`));
  for (const name of ['edit', 'trash']) assert.match(documents, new RegExp(`Icon name="${name}"`));
  assert.match(conversations, /aria-label=\{conversation\.pinned \? `Unpin/);
  assert.match(conversations, /title=\{conversation\.pinned \? 'Unpin conversation' : 'Pin conversation'\}/);
  assert.match(documents, /aria-label=\{`Delete \$\{document\.title/);
  assert.match(status, /Waiting for quota/);
  assert.match(status, /aria-label=\{`Document status:/);
});
