import React from 'react';

export function AssistantMark({ size = 18, className = '' }) {
  return React.createElement('svg', {
    className,
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    preserveAspectRatio: 'xMidYMid meet',
    focusable: 'false',
    style: { display: 'block', flex: '0 0 auto' },
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    children: [
      React.createElement('path', { key: 'page', d: 'M5.25 2.5h8.1l4.4 4.4v5.2M5.25 2.5v19h6.2' }),
      React.createElement('path', { key: 'fold', d: 'M13.35 2.65v4.4h4.2' }),
      React.createElement('path', { key: 'text', d: 'M8 10h4.7M8 13h3.1' }),
      React.createElement('circle', { key: 'lens', cx: 15.1, cy: 15.2, r: 3.15 }),
      React.createElement('path', { key: 'handle', d: 'm17.45 17.55 3.15 3.15' }),
    ],
  });
}
