import { Link } from 'react-router';
import { formatRelativeDate } from '../../utils/format.js';
import { Icon } from '../Icon.jsx';

export function ConversationList({ conversations, activeId, onDelete, compact = false }) {
  if (!conversations.length) return <p className="conversation-empty">Your conversations will appear here.</p>;
  return (
    <div className={`conversation-list${compact ? ' conversation-list-compact' : ''}`}>
      {conversations.map((conversation) => (
        <div className={`conversation-item${activeId === conversation._id ? ' conversation-active' : ''}`} key={conversation._id}>
          <Link to={`/chat/${conversation._id}`} className="conversation-link">
            <span className="conversation-title">{conversation.title || 'Untitled conversation'}</span>
            <span className="conversation-date">{formatRelativeDate(conversation.lastMessageAt || conversation.updatedAt)}</span>
          </Link>
          {onDelete && <button className="icon-button conversation-delete" title="Delete conversation" aria-label="Delete conversation" onClick={() => onDelete(conversation)}><Icon name="close" size={14} /></button>}
        </div>
      ))}
    </div>
  );
}
