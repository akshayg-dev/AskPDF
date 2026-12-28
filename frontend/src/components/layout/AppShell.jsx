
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
  const { user, logout, changePassword } = useAuth();
  const navigate = useNavigate();
  const accountRef = useRef(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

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
    try {
      await logout();
    } catch {
      // Local session cleanup still takes place in the auth provider.
    }
    navigate('/login', { replace: true });
  };

  const openPasswordModal = () => {
    setMenuOpen(false);
    setPasswordError('');
    setPasswordModalOpen(true);
  };

  const closePasswordModal = () => {
    if (changingPassword) return;

    setPasswordModalOpen(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError('');
  };

  const submitPasswordChange = async (event) => {
    event.preventDefault();
    setPasswordError('');

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    if (
      newPassword.length < 10 ||
      !/[A-Za-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword) ||
      new TextEncoder().encode(newPassword).length > 72
    ) {
      setPasswordError(
        'Password must contain at least 10 characters, including a letter and a number, and must not exceed 72 UTF-8 bytes.'
      );
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordError('New password must be different from your current password.');
      return;
    }

    setChangingPassword(true);

    try {
      await changePassword({ currentPassword, newPassword });
      navigate('/login', {
        replace: true,
        state: { notice: 'Password changed successfully. Please sign in again.' },
      });
    } catch (error) {
      setPasswordError(error.message || 'Unable to change password.');
    } finally {
      setChangingPassword(false);
    }
  };

  const initials = (user?.name || user?.email || 'A')
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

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
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `nav-link${isActive ? ' active' : ''}`
              }
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-help">
          <div className="help-mark"><Icon name="shield" size={17} /></div>
          <div>
            <strong>Your documents stay yours</strong>
            <span>Private by default</span>
          </div>
        </div>

        <div className="account-area" ref={accountRef}>
          <button
            className="account-trigger"
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={`Account for ${user?.name || user?.email}`}
          >
            <span className="avatar">{initials}</span>
            <span className="account-meta">
              <strong>{user?.name}</strong>
              <span>{user?.email}</span>
            </span>
            <Icon
              name="chevron"
              size={15}
              className={`account-chevron${menuOpen ? ' account-chevron-open' : ''}`}
            />
          </button>

          {menuOpen && (
            <div className="account-menu" role="menu" aria-label="Account menu">
              <div className="account-menu-identity">
                <span className="avatar">{initials}</span>
                <span>
                  <strong>{user?.name}</strong>
                  <small>{user?.email}</small>
                </span>
              </div>

              <div className="account-menu-divider" />

              <button
                type="button"
                role="menuitem"
                className="account-menu-action"
                onClick={openPasswordModal}
              >
                <Icon name="lock" size={16} />
                <span>Change password</span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="account-menu-action account-signout"
                onClick={signOut}
                disabled={signingOut}
              >
                <Icon name="logout" size={16} />
                <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      <main className="main-content">
        <Outlet />
      </main>

      {passwordModalOpen && (
        <div
          className="password-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closePasswordModal();
          }}
        >
          <section
            className="password-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="password-modal-title"
          >
            <div className="password-modal-header">
              <div>
                <h2 id="password-modal-title">Change password</h2>
                <p>Choose a new password for your account.</p>
              </div>
              <button
                type="button"
                className="password-modal-close"
                onClick={closePasswordModal}
                disabled={changingPassword}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form onSubmit={submitPasswordChange}>
              <label htmlFor="current-password">Current password</label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />

              <label htmlFor="new-password">New password</label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />

              <label htmlFor="confirm-password">Confirm new password</label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />

              <p className="password-requirements">
                At least 10 characters, including a letter and a number.
              </p>

              {passwordError && (
                <p className="password-error" role="alert">
                  {passwordError}
                </p>
              )}

              <div className="password-modal-actions">
                <button
                  type="button"
                  onClick={closePasswordModal}
                  disabled={changingPassword}
                >
                  Cancel
                </button>
                <button type="submit" disabled={changingPassword}>
                  {changingPassword ? 'Updating…' : 'Update password'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
