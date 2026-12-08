import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sessions, courses, venues, students, users, courseEnrollments, attendanceRecords } from '@/drizzle/schema';
import { loadSessionFaculty, sessionHasFaculty, facultyNamesJoined } from '@/lib/session-faculty';
import { eq, and, asc, isNotNull, inArray, sql } from 'drizzle-orm';
import { getSnapshotsBetween, wifiErrorResponse } from '@/lib/wifi-snapshots';
import { getISTDateString, getISTTimeString } from '@/lib/ist-date';

// Robust MAC normalizer
const normalizeMac = (mac) => {
  if (!mac) return '';
  return mac.trim().toUpperCase().replace(/[-.\s]/g, ':').replace(/:+/g, ':').replace(/^:|:$/g, '');
};
const isValidMac = (mac) => /^([A-F0-9]{2}:){5}[A-F0-9]{2}$/.test(mac);

export async function sessionsByDateHandler(req) {
  try {
    const { searchParams } = new URL(req.url);
    const date = searchParams.get('date') || getISTDateString(); // IST date

    // Fetch sessions for the given date with course, faculty, venue info
    const sessionList = await db
      .select({
        id: sessions.id,
        title: sessions.title,
        session_date: sessions.sessionDate,
        start_time: sessions.startTime,
        end_time: sessions.endTime,
        status: sessions.status,
        courses: {
          id: courses.id,
          name: courses.name,
        },
        venues: {
          id: venues.id,
          name: venues.name,
          building: venues.building,
          router_bssid: venues.routerBssid,
        },
      })
      .from(sessions)
      .leftJoin(courses, eq(sessions.courseId, courses.id))
      .leftJoin(venues, eq(sessions.venueId, venues.id))
      .where(req.facultyScope ? and(eq(sessions.sessionDate, date), sessionHasFaculty(req.facultyScope)) : eq(sessions.sessionDate, date))
      .orderBy(asc(sessions.startTime));

    const facultyBySession = await loadSessionFaculty((sessionList || []).map(s => s.id));

    // Enrolled students recorded as present or partial (Wi-Fi, QR or admin), as listed per session.
    const sessionIds = (sessionList || []).map(s => s.id);
    const attendedRows = sessionIds.length ? await db
      .select({ sessionId: attendanceRecords.sessionId, count: sql`count(distinct ${attendanceRecords.studentId})::int` })
      .from(attendanceRecords)
      .innerJoin(sessions, eq(sessions.id, attendanceRecords.sessionId))
      .innerJoin(courseEnrollments, and(eq(courseEnrollments.courseId, sessions.courseId), eq(courseEnrollments.studentId, attendanceRecords.studentId)))
      .innerJoin(users, and(eq(users.id, attendanceRecords.studentId), eq(users.isActive, true)))
      .where(and(inArray(attendanceRecords.sessionId, sessionIds), inArray(attendanceRecords.status, ['present', 'partial'])))
      .groupBy(attendanceRecords.sessionId) : [];
    const attendedBySession = new Map(attendedRows.map(r => [r.sessionId, r.count]));

    // Fetch all students with MAC addresses (for matching)
    const allStudents = await db
      .select({
        id: students.id,
        mac_address: students.macAddress,
      })
      .from(students)
      .innerJoin(users, eq(students.id, users.id))   // students.id IS the user FK
      .where(
        and(
          isNotNull(students.macAddress),
          eq(users.isActive, true)
        )
      );

    const studentMacs = new Set(
      (allStudents || [])
        .map(s => normalizeMac(s.mac_address))
        .filter(mac => mac && isValidMac(mac))
    );

    const currentTime = getISTTimeString(); // HH:MM:SS in IST
    const today = getISTDateString();       // YYYY-MM-DD in IST

    const enrichedSessions = await Promise.all((sessionList || []).map(async (session) => {
      const isToday = date === today;
      const isOngoing = isToday && session.start_time <= currentTime && session.end_time > currentTime;
      const isCompleted = session.status === 'completed' || (!isOngoing && (date < today || (isToday && session.end_time <= currentTime)));

      // Build time window: start_time → end_time + 2 minutes
      const sessionStartDate = new Date(`${date}T${session.start_time}+05:30`);
      const sessionEndDate = new Date(`${date}T${session.end_time}+05:30`);
      sessionEndDate.setMinutes(sessionEndDate.getMinutes() + 2); // +2 min buffer

      // Get wifi_snapshots within the session time window
      const snapshots = await getSnapshotsBetween(
        sessionStartDate.toISOString(),
        sessionEndDate.toISOString(),
        { columns: 'iw_dump, captured_at' }
      );

      // Count unique students detected with signal > 2
      const seenStudentMacs = new Set();

      (snapshots || []).forEach(snap => {
        let parsedClients = [];
        try {
          let dump = snap.iw_dump;
          if (typeof dump === 'string') dump = JSON.parse(dump);
          if (typeof dump === 'string') dump = JSON.parse(dump);
          parsedClients = Array.isArray(dump) ? dump : [];
        } catch (e) { parsedClients = []; }

        parsedClients.forEach(c => {
          if (!c.mac || c.mac.trim() === '') return;
          // Signal filter intentionally disabled — nmap devices have signal=null
          // which parses to 0 and were incorrectly excluded.

          const mac = normalizeMac(c.mac);
          if (!isValidMac(mac)) return;

          if (studentMacs.has(mac)) {
            seenStudentMacs.add(mac);
          }
        });
      });

      const facultyName = facultyNamesJoined(facultyBySession.get(session.id));

      return {
        id: session.id,
        title: session.title,
        sessionDate: session.session_date,
        startTime: session.start_time,
        endTime: session.end_time,
        status: isOngoing ? 'ongoing' : isCompleted ? 'completed' : 'scheduled',
        courseName: session.courses?.name || '',
        courseId: session.courses?.id || null,
        facultyName,
        venueName: session.venues?.name || '',
        venueBuilding: session.venues?.building || '',
        detectedStudents: seenStudentMacs.size,
        attendedStudents: attendedBySession.get(session.id) || 0,
        snapshotCount: (snapshots || []).length,
      };
    }));

    return NextResponse.json({ sessions: enrichedSessions, date });
  } catch (err) {
    const wifiRes = wifiErrorResponse(err);
    if (wifiRes) return wifiRes;
    console.error('Sessions by date error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
