import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../../context/AuthContext.jsx';
import { Icon } from '../Icon.jsx';
import { AssistantMark } from '../chat/AssistantMark.js';

const navItems = [
  { to: '/', label: 'Overview', icon: 'home', end: true },
  { to: '/documents', label: 'Documents', icon: 'files' },
  { to: '/chat', label: 'Ask your documents', icon: 'chat' },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const accountRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOutside = (event) => {
      if (!accountRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

  const signOut = async () => {
    setSigningOut(true);
    try { await logout(); } catch { /* Local session cleanup still takes place in the auth provider. */ }
    navigate('/login', { replace: true });
  };

  const initials = (user?.name || user?.email || 'A').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand" aria-label="AskPDF overview">
          <span className="brand-mark"><AssistantMark size={18} /></span>
          <span>ask<span className="brand-light">pdf</span></span>
        </NavLink>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-help">
          <div className="help-mark"><Icon name="shield" size={17} /></div>
          <div><strong>Your documents stay yours</strong><span>Private by default</span></div>
        </div>
        <div className="account-area" ref={accountRef}>
          <button className="account-trigger" type="button" onClick={() => setMenuOpen((open) => !open)} aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`Account for ${user?.name || user?.email}`}>
            <span className="avatar">{initials}</span>
            <span className="account-meta"><strong>{user?.name}</strong><span>{user?.email}</span></span>
            <Icon name="chevron" size={15} className={`account-chevron${menuOpen ? ' account-chevron-open' : ''}`} />
          </button>
          {menuOpen && <div className="account-menu" role="menu" aria-label="Account menu">
            <div className="account-menu-identity"><span className="avatar">{initials}</span><span><strong>{user?.name}</strong><small>{user?.email}</small></span></div>
            <div className="account-menu-divider" />
            <button type="button" role="menuitem" className="account-menu-action account-signout" onClick={signOut} disabled={signingOut}><Icon name="logout" size={16} /><span>{signingOut ? 'Signing out…' : 'Sign out'}</span></button>
          </div>}
        </div>
      </aside>
      <main className="main-content"><Outlet /></main>
    </div>
  );
}
