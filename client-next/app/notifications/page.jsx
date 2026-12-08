'use client';

import React, { useState, useEffect, useCallback } from 'react';
import '../Dashboard.css';
import { Bell, Search, Menu
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '@/lib/api';
import NotificationBell from '../components/NotificationBell';
import StudentSidebar from '@/app/components/StudentSidebar';

export default function NotificationsPage() {
  const { user, authReady } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const displayName = user
    ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Student'
    : 'Student';


  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get('/api/student/notifications');
      setNotifications(data.notifications || []);
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady) fetchNotifications();
  }, [authReady, fetchNotifications]);

  const markRead = async (id) => {
    await api.patch('/api/student/notifications', { notification_ids: [id] });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  };

  const markAllRead = async () => {
    await api.patch('/api/student/notifications', { mark_all: true });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="dashboard-container student-shell">
      <StudentSidebar open={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} />

      <div className="main-content">
        <div className="content-center full-width">
          <header className="dashboard-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div className="mobile-menu-btn" onClick={() => setIsMobileMenuOpen(true)} style={{ cursor: 'pointer' }}><Menu size={24} /></div>
              <h1>Notifications</h1>
            </div>
            <div className="header-actions">
              <NotificationBell />
            </div>
          </header>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <span style={{ fontSize: '0.82rem', color: '#888' }}>
              {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #e0e0e0', background: '#fff', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}
              >
                Mark all read
              </button>
            )}
          </div>

          <div style={{ background: '#fff', borderRadius: '12px', border: '1px solid #e8e8e8', overflow: 'hidden' }}>
            {loading ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: '#aaa' }}>Loading...</div>
            ) : notifications.length === 0 ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: '#aaa' }}>
                <Bell size={32} color="#ddd" style={{ marginBottom: '12px' }} />
                <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>No notifications</div>
              </div>
            ) : (
              notifications.map((n, i) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => { if (!n.is_read) markRead(n.id); }}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    padding: '14px 1.5rem',
                    border: 'none',
                    borderBottom: i < notifications.length - 1 ? '1px solid #f5f5f5' : 'none',
                    background: n.is_read ? '#fff' : '#f8fbff',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#111' }}>{n.title}</span>
                    <span style={{ fontSize: '0.72rem', color: '#aaa' }}>
                      {n.created_at ? new Date(n.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                    </span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: '#666', margin: 0, lineHeight: 1.5 }}>{n.message}</p>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
