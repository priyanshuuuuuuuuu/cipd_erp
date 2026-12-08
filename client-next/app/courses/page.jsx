'use client';

import React, { useState, useEffect, useCallback } from 'react';
import '../Dashboard.css';
import { BookOpen, Search, Menu,
    User
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../contexts/AuthContext';
import { api } from '@/lib/api';
import StudentSidebar from '@/app/components/StudentSidebar';

export default function CoursesPage() {
    const router = useRouter();
    const { user, authReady } = useAuth();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    const navTo = (p) => router.push(p);

    const fetchCourses = useCallback(async () => {
        try {
            const data = await api.get('/api/courses');
            setCourses(data.courses || []);
        } catch (e) {
            console.error('Failed to fetch courses:', e);
            setCourses([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { if (authReady) fetchCourses(); }, [fetchCourses, authReady]);

    const filtered = courses.filter(c => {
        const q = search.toLowerCase();
        return !q
            || (c.name || '').toLowerCase().includes(q)
            || (c.code || '').toLowerCase().includes(q)
            || (c.faculty_name || '').toLowerCase().includes(q);
    });

    return (
        <div className="dashboard-container student-shell">
            <div className={`sidebar-overlay ${isMobileMenuOpen ? 'visible' : ''}`} onClick={() => setIsMobileMenuOpen(false)} />
            <StudentSidebar open={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} />

            <div className="main-content" style={{ flexDirection: 'column', overflowY: 'auto' }}>
                <header className="dashboard-header" style={{ padding: '1rem 2rem', borderBottom: '1px solid #f0f0f0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div className="mobile-menu-btn" onClick={() => setIsMobileMenuOpen(true)} style={{ cursor: 'pointer' }}><Menu size={24} /></div>
                        <h1>Courses</h1>
                    </div>
                    <div className="header-actions">
                        <div className="search-bar"><Search size={16} color="#aaa" /><input type="text" placeholder="Search courses..." className="search-input" value={search} onChange={e => setSearch(e.target.value)} /></div>
                        <img src="/logo.png" alt="Logo" style={{ height: '35px' }} />
                    </div>
                </header>

                {loading ? (
                    <div style={{ padding: '1.5rem 2rem' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1rem' }}>{[1,2,3,4].map(i => (
                            <div key={i} style={{ background: '#fff', border: '1px solid #e8e8e8', borderRadius: '16px', padding: '1.5rem' }}>
                                <div style={{ width: '60px', height: '20px', borderRadius: '6px', background: '#f0f0f0', marginBottom: '12px', animation: 'shimmer 1.5s infinite', animationDelay: `${i * 0.15}s` }} />
                                <div style={{ width: `${60 + i * 8}%`, height: '14px', borderRadius: '4px', background: '#f0f0f0', marginBottom: '16px', animation: 'shimmer 1.5s infinite', animationDelay: `${i * 0.2}s` }} />
                                <div style={{ width: '50%', height: '10px', borderRadius: '3px', background: '#f5f5f5', marginBottom: '8px', animation: 'shimmer 1.5s infinite', animationDelay: `${i * 0.25}s` }} />
                                <div style={{ width: '40%', height: '10px', borderRadius: '3px', background: '#f5f5f5', animation: 'shimmer 1.5s infinite', animationDelay: `${i * 0.3}s` }} />
                            </div>
                        ))}</div>
                    </div>
                ) : (
                    <div style={{ padding: '1.5rem 2rem', flex: 1 }}>
                        <div style={{ fontSize: '0.85rem', color: '#888', marginBottom: '1rem' }}>{filtered.length} course{filtered.length !== 1 ? 's' : ''} enrolled</div>

                        {filtered.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '4rem', background: '#fff', borderRadius: '16px', border: '1px solid #e8e8e8' }}>
                                <BookOpen size={40} color="#e0e0e0" style={{ marginBottom: '12px' }} />
                                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#555' }}>No courses found</div>
                                <div style={{ fontSize: '0.8rem', color: '#aaa', marginTop: '6px' }}>Try adjusting your search term.</div>
                            </div>
                        ) : (
                            <div className="st-modules">
                                {filtered.map((course) => (
                                    <div key={course.id} className="st-module" onClick={() => navTo(`/courses/${course.id}`)}>
                                        <div className="st-module-top" />
                                        <div className="st-module-body">
                                            <div className="st-module-icon"><BookOpen size={20} /></div>
                                            <h3>{course.name}</h3>
                                            {course.code && <span className="st-module-code">{course.code}</span>}
                                            {course.description && <p>{course.description}</p>}
                                            {course.faculty_name && (
                                                <div className="st-module-faculty"><User size={14} /> {course.faculty_name}</div>
                                            )}
                                            <div className="st-module-foot">
                                                {course.sessions_count != null && <span><strong>{course.sessions_count}</strong> sessions</span>}
                                                {course.materials_count != null && (
                                                    <button type="button" onClick={(e) => { e.stopPropagation(); navTo(`/courses/${course.id}?tab=Materials`); }}>
                                                        <strong>{course.materials_count}</strong> materials
                                                    </button>
                                                )}
                                                {course.assignments_count != null && (
                                                    <button type="button" onClick={(e) => { e.stopPropagation(); navTo(`/courses/${course.id}?tab=Assignments`); }}>
                                                        <strong>{course.assignments_count}</strong> assignments
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
            <style>{`@keyframes shimmer { 0% { opacity: 0.4; } 50% { opacity: 1; } 100% { opacity: 0.4; } }`}</style>
        </div>
    );
}
