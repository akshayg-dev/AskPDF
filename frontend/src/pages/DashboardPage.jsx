import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { conversationsApi } from '../services/api.js';
import { useDocuments } from '../hooks/useDocuments.js';
import { formatRelativeDate } from '../utils/format.js';
import { Icon } from '../components/Icon.jsx';
import { DocumentList } from '../components/documents/DocumentList.jsx';
import { EmptyState, Loading, Notice, PageHeading } from '../components/ui/Feedback.jsx';

export function DashboardPage() {
  const { documents, pagination, loading, error, refresh } = useDocuments();
  const [conversations, setConversations] = useState([]);
  const [conversationError, setConversationError] = useState('');

  useEffect(() => {
    conversationsApi.list()
      .then((response) => setConversations(response.data.conversations))
      .catch((requestError) => setConversationError(requestError.message || 'Could not load recent conversations.'));
  }, []);

  const activeProcessing = documents.filter((document) => ['queued', 'processing'].includes(document.status)).length;

  return (
    <div className="page dashboard-page">
      <PageHeading eyebrow="YOUR WORKSPACE" title="Good work starts with good context." description="Your documents and conversations, all in one place." action={<Link to="/documents" className="button button-primary"><Icon name="plus" size={17} /> Add documents</Link>} />
      {error && <Notice>{error}</Notice>}
      <div className="overview-grid">
        <article className="overview-card overview-card-featured">
          <div className="overview-card-label"><span className="overview-icon"><Icon name="files" size={17} /></span><span>Documents</span></div>
          <div className="overview-value">{loading ? '—' : pagination?.total ?? 0}</div>
          <div className="overview-foot"><span>Your workspace library</span><Link to="/documents">Manage <Icon name="arrow" size={14} /></Link></div>
        </article>
        <article className="overview-card">
          <div className="overview-card-label"><span className="overview-icon overview-icon-muted"><Icon name="refresh" size={16} /></span><span>Processing</span></div>
          <div className="overview-value">{loading ? '—' : activeProcessing}</div>
          <div className="overview-foot"><span>Recent documents in progress</span><span className="live-dot-label"><i /> Live</span></div>
        </article>
        <article className="overview-card">
          <div className="overview-card-label"><span className="overview-icon overview-icon-muted"><Icon name="chat" size={16} /></span><span>Recent conversations</span></div>
          <div className="overview-value">{conversationError ? '—' : conversations.length >= 100 ? '100+' : conversations.length}</div>
          <div className="overview-foot"><span>Your recent discussions</span><Link to="/chat">Open chat <Icon name="arrow" size={14} /></Link></div>
        </article>
      </div>

      <div className="dashboard-columns">
        <section className="content-panel">
          <div className="panel-heading"><div><p className="eyebrow">LIBRARY</p><h2>Recent documents</h2></div><Link className="subtle-link" to="/documents">View all <Icon name="arrow" size={14} /></Link></div>
          {loading ? <Loading label="Loading documents" /> : <DocumentList documents={documents.slice(0, 5)} onChanged={refresh} emptyTitle="Your library is ready" emptyDescription="Upload a PDF and AskPDF will make it searchable." action={<Link to="/documents" className="button button-secondary">Upload a document</Link>} />}
        </section>
        <section className="content-panel recent-conversations-panel">
          <div className="panel-heading"><div><p className="eyebrow">CHAT HISTORY</p><h2>Recent conversations</h2></div><Link className="subtle-link" to="/chat">Open chat <Icon name="arrow" size={14} /></Link></div>
          {conversationError && <Notice>{conversationError}</Notice>}
          {!conversationError && conversations.length === 0 ? <EmptyState icon="chat" title="A good question is a start" description="Ask something about your documents when you are ready." action={<Link to="/chat" className="button button-secondary">Start a conversation</Link>} /> : (
            <div className="dashboard-conversations">{conversations.slice(0, 5).map((conversation) => <Link className="dashboard-conversation" to={`/chat/${conversation._id}`} key={conversation._id}><span className="conversation-bullet"><Icon name="chat" size={15} /></span><span className="dashboard-conversation-copy"><strong>{conversation.title || 'Untitled conversation'}</strong><span>{formatRelativeDate(conversation.lastMessageAt || conversation.updatedAt)}</span></span><Icon name="arrow" size={15} /></Link>)}</div>
          )}
        </section>
      </div>
      <div className="dashboard-bottom-note"><Icon name="shield" size={16} /><span>Documents are private to your account. Answers are grounded in the sources you choose.</span></div>
    </div>
  );
}
