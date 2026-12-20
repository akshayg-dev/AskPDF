import { Icon } from '../Icon.jsx';

export function Notice({ children, tone = 'error', onDismiss }) {
  if (!children) return null;
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span>{children}</span>
      {onDismiss && <button className="icon-button notice-close" aria-label="Dismiss" onClick={onDismiss}><Icon name="close" size={15} /></button>}
    </div>
  );
}

export function Loading({ label = 'Loading' }) {
  return <div className="loading-state" role="status"><span className="spinner" />{label}</div>;
}

export function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {action && <div className="heading-action">{action}</div>}
    </div>
  );
}

export function EmptyState({ icon = 'files', title, description, action }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon name={icon} size={21} /></div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
