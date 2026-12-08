# Attendance Point System — Before and After

Last updated: 2026-11-24

This document explains how attendance points were calculated **before** the overhaul, and how they are calculated **now** (Wi-Fi detection + QR scans).

---

## 1. Old system (Wi-Fi duration based)

Points came entirely from Wi-Fi pings recorded throughout the class.

**Arrival bonus**

| First detected | Points |
|---|---|
| ≤ 6 min after start | +1 |
| > 6 min after start | +0 |

**Duration score** (time between first and last detection ÷ session length)

| Duration | Points |
|---|---|
| ≥ 80% | +4 |
| ≥ 70% | +3 |
| ≥ 60% | +2 |
| ≥ 50% | +1 |
| < 50% | +0.5 |

**Other rules**

- Maximum score: **5** (on-time +1, duration ≥ 80% +4).
- Detected but < 25% duration → status **Absent** (points still awarded).
- No-show, no approved leave → **−2**, Absent.
- No-show with approved leave → 0, Leave.
- QR scans were stored but **did not change points**; a scan only forced the status to Present.

---

## 2. New system (start QR or Wi-Fi, plus end QR)

Points are now built from three parts:

| Part | Points | Rule |
|---|---|---|
| **Start of class — QR** | **+5** | Student scans the QR shown before class. |
| **Start of class — Wi-Fi** | **+4 / +3 / +2** | Only if the student did **not** scan the start QR. Based on first detection after class start (see below). |
| **End of class — QR** | **+2** | Student scans the QR shown after class. Always added on top. |

### Start QR and Wi-Fi are either/or

A student gets **one** of them, never both:

- Scanned the start QR → 5 points. Wi-Fi detection is ignored.
- Did not scan the start QR → the Wi-Fi tier applies.

### Wi-Fi tiers (only when no start QR was scanned)

Measured from the student's **first detection** after class start. Duration in class no longer matters.

| First detected | Points |
|---|---|
| 0–5 min after start (or before start) | +4 |
| 5–10 min | +3 |
| 10–15 min | +2 |
| After 15 min | +0 |

A small 6-second buffer is applied for scanner/cron lag, in the student's favour (someone seen at 5:03 still gets the 0–5 min tier).

### QR windows

| QR | Shown | Accepts scans |
|---|---|---|
| Start | 5 minutes before class | Until class start time |
| End | At class end | Until 15 minutes after class end |

In production the QR code rotates every 5 seconds, so a screenshot stops working almost immediately. In local development mode the code stays the same for the whole window (testing convenience only).

### Maximum and minimum

- **Maximum: 7** (start QR 5 + end QR 2).
- With Wi-Fi only (no start QR): up to 4 + 2 = 6.
- There is no automatic negative score any more.

### Status

- **Present** if total points > 0.
- **Absent** if total points = 0 and no approved leave.
- **Leave** if total points = 0 and the student has approved leave.
- Positive points win over leave: a student on approved leave who scans in is Present.
- During a live class, Wi-Fi points are not shown yet (they are finalised after class); QR points count immediately.

### Removed from the old system

- Duration score (80/70/60/50% tiers).
- The 6-minute arrival bonus.
- The 25% minimum-duration rule for presence.
- The −2 penalty for no-shows.

---

## 3. Worked examples

| Scenario | Start | End QR | Total | Status |
|---|---|---|---|---|
| Scans start QR, scans end QR | 5 (QR) | +2 | **7** | Present |
| Scans start QR only | 5 (QR) | 0 | **5** | Present |
| Scans start QR and is also on Wi-Fi at 2 min | 5 (QR, Wi-Fi ignored) | 0 | **5** | Present |
| No start QR, Wi-Fi at 3 min, scans end QR | 4 (Wi-Fi) | +2 | **6** | Present |
| No start QR, Wi-Fi at 7 min | 3 | 0 | **3** | Present |
| No start QR, Wi-Fi at 12 min | 2 | 0 | **2** | Present |
| No start QR, Wi-Fi first seen at 20 min | 0 | 0 | **0** | Absent |
| Only scans end QR | 0 | +2 | **2** | Present |
| No scan, not on Wi-Fi | 0 | 0 | **0** | Absent |
| No scan, approved leave | 0 | 0 | **0** | Leave |

---

## 4. Admin overrides and penalty (unchanged mechanics)

- **Mark present (custom points):** admin can set any value from **−2 to 7** (default 5). The record is flagged ADMIN and later processing will not overwrite it.
- **Mark leave:** 0 points, status Leave.
- **Faking-attendance penalty ("mark absent"):** the session gets **−2** points and Absent, flagged as a penalty. Every other session of the same course within **±7 days** is also set to Absent with 0 points (this overwrites points those sessions already had). Penalty and override records are locked: Wi-Fi processing and QR scans do not change them.

This is the only automatic source of a negative score.

---

## 5. Where it is in the code

| What | File |
|---|---|
| Point rules and status | `client-next/lib/attendance-points.js` |
| Wi-Fi processing + QR totals in the database | `client-next/lib/process-session-attendance.js` |
| Admin session view | `client-next/lib/attendance/session-students.js` |
| QR scan and point award | `client-next/app/api/students/attendance/qr/route.js` |
| QR display window | `client-next/lib/qr-attendance-window.mjs` |
| Override / penalty | `client-next/app/api/admin/attendance/override/route.js` |
| Unit tests | `client-next/scripts/test-attendance-points.js` (`node scripts/test-attendance-points.js`) |
| Admin info modal | `client-next/app/admin/attendance/page.jsx` |
| Student "How you earn points" card | `client-next/app/attendance/page.jsx` |

---

## 6. Rollout notes

- No new database migration is needed. The points column (`numeric(3,2)`) holds up to 9.99, and the QR scan table comes from `migrations/cohort/0007_qr_attendance.sql`, which must be applied.
- Sessions processed under the old rules keep their old points until reprocessed.
- The router script (`RouterCodesForAttendance/wifi_monitor.py`) still pings throughout class. Scoring only uses the first detection, so this is harmless, but it can be limited to the first 15 minutes if you want fewer pings.
