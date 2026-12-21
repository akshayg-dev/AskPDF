import { useState } from 'react';
import { Link } from 'react-router';
import { formatConversationTimestamp, getConversationActivityTimestamp } from '../../utils/format.js';
import { Icon } from '../Icon.jsx';

function ConversationRow({ conversation, active, onDelete, onRename, onPin }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(conversation.title || '');
  const [busy, setBusy] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || busy) return;
    setBusy(true);
    try { if (await onRename(conversation._id, cleanTitle)) setEditing(false); }
    finally { setBusy(false); }
  };

  return <div className={`conversation-item${active ? ' conversation-active' : ''}`}>
    {editing ? <form className="conversation-rename-form" onSubmit={submit}>
      <input aria-label="Conversation title" autoFocus required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} />
      <button type="submit" disabled={busy || !title.trim()} aria-label="Save conversation title"><Icon name="check" size={14} /></button>
      <button type="button" disabled={busy} onClick={() => { setTitle(conversation.title || ''); setEditing(false); }} aria-label="Cancel rename"><Icon name="close" size={14} /></button>
    </form> : <>
      <Link to={`/chat/${conversation._id}`} className="conversation-link">
        <span className="conversation-title">{conversation.pinned ? 'Pinned · ' : ''}{conversation.title || 'Untitled conversation'}</span>
        <span className="conversation-date">{formatConversationTimestamp(getConversationActivityTimestamp(conversation))}</span>
      </Link>
      {onPin && <button className={`icon-button conversation-action${conversation.pinned ? ' conversation-pinned-action' : ''}`} title={conversation.pinned ? 'Unpin conversation' : 'Pin conversation'} aria-label={conversation.pinned ? `Unpin ${conversation.title}` : `Pin ${conversation.title}`} disabled={pinBusy} onClick={async () => { setPinBusy(true); try { await onPin(conversation._id, !conversation.pinned); } finally { setPinBusy(false); } }}><Icon name="pin" size={15} /></button>}
      {onRename && <button className="icon-button conversation-action" title="Rename conversation" aria-label={`Rename ${conversation.title}`} onClick={() => { setTitle(conversation.title || ''); setEditing(true); }}><Icon name="edit" size={15} /></button>}
      {onDelete && <button className="icon-button conversation-delete" title="Delete conversation" aria-label={`Delete ${conversation.title}`} onClick={() => onDelete(conversation)}><Icon name="trash" size={15} /></button>}
    </>}
  </div>;
}

export function ConversationList({ conversations, activeId, onDelete, onRename, onPin, compact = false }) {
  if (!conversations.length) return <p className="conversation-empty">Your conversations will appear here.</p>;
  const pinned = conversations.filter((conversation) => conversation.pinned);
  const regular = conversations.filter((conversation) => !conversation.pinned);
  const rows = (items) => items.map((conversation) => <ConversationRow key={conversation._id} conversation={conversation} active={activeId === conversation._id} onDelete={onDelete} onRename={onRename} onPin={onPin} />);
  return <div className={`conversation-list${compact ? ' conversation-list-compact' : ''}`}>
    {pinned.length > 0 && <><p className="conversation-group-label">PINNED</p>{rows(pinned)}</>}
    {regular.length > 0 && <>{pinned.length > 0 && <p className="conversation-group-label">RECENT</p>}{rows(regular)}</>}
  </div>;
}
