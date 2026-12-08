'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutGrid, Users, BookOpen, MessageSquare, Trophy, Calendar, AlertCircle, Settings, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import CohortSlot from './CohortSlot';

// The one list of student destinations on desktop. Add new pages here, not in individual pages.
const LINKS = [
    { href: '/dashboard', label: 'Home', icon: LayoutGrid },
    { href: '/attendance', label: 'Attendance', icon: Users },
    { href: '/grades', label: 'Grades', icon: BookOpen },
    { href: '/teachers', label: 'Teachers', icon: Users },
    { href: '/feedback', label: 'Feedback', icon: MessageSquare },
    { href: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    { href: '/courses', label: 'Courses', icon: BookOpen },
    { href: '/calendar', label: 'Calendar', icon: Calendar },
    { href: '/notifications', label: 'Reminders & notifications', icon: AlertCircle },
];

/** `open` / `onClose` drive the slide-in menu on small screens. The avatar opens the profile page unless
 *  the page passes its own `onAvatarClick`. */
export default function StudentSidebar({ open = false, onClose, onAvatarClick }) {
    const { user, logout } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const displayName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Student' : 'Student';

    const item = ({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
            <Link key={href} href={href} className={`nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onClose}>
                <Icon size={18} /> <span>{label}</span>
            </Link>
        );
    };

    return (
        <aside className={`sidebar ${open ? 'open' : ''}`}>
            <div>
                <div className="user-profile">
                    <div className="user-avatar" onClick={onAvatarClick || (() => router.push('/profile'))} style={{ cursor: 'pointer' }}>
                        <img src="/studentPic.png" alt="Student" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                    </div>
                    <div className="user-info"><h3>{displayName}</h3><p>{user?.email}</p></div>
                </div>
                <CohortSlot />
                <nav className="nav-menu">{LINKS.map(item)}</nav>
            </div>
            <div className="sidebar-footer">
                {item({ href: '/settings', label: 'Settings', icon: Settings })}
                <div className="nav-item" onClick={async () => { await logout(); router.push('/'); }} style={{ cursor: 'pointer' }}><LogOut size={18} /> <span>Log out</span></div>
            </div>
        </aside>
    );
}
