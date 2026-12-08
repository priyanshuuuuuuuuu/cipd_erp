// Demo data for cohort "Test#1" (schema test_1) in the SANDBOX database cipd_test: past 5 days .. next 5 days.
//
//   node scripts/test-data/test_1_demo_seed.mjs                  dry run (everything is rolled back)
//   node scripts/test-data/test_1_demo_seed.mjs --commit         write it
//   options: --base http://localhost:3000   (where the app serving the sample PDFs runs)
//
// * Re-runnable: it REPLACES all class activity in test_1 (classes, attendance, feedback, coursework, notifications...)
//   with fresh data dated relative to today (IST). Run it again on the demo day to move the dates.
// * Accounts, passwords and logins of existing users are not changed.
// * Queues no email: notification_stream rows are only 'sent' / 'failed' history.
// * Attendance is built from QR scans, so opening a class (which recalculates attendance) gives the same numbers.
// * Runs against cipd_test unless --production is given.
//
// --production  writes to Test#1 in the REAL database cipd (back it up first). Differences:
//   * rows made by hand in Test#1 are kept; only rows from earlier seed runs (ids starting 5eed5eed) are replaced
//   * materials link to public web pages (the sample PDFs are not on the server) unless --base is given
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const COMMIT = args.includes('--commit');
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const PROD = args.includes('--production');
const DB = PROD ? 'cipd' : 'cipd_test';
const BASE = (opt('base') || (PROD ? '' : 'http://localhost:3000')).replace(/\/$/, ''); // '' = no sample PDFs
const SAMPLE_PDF = 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';
const envUrl = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').match(/^DATABASE_URL="?([^"\r\n]+)"?/m)?.[1];
const url = envUrl.replace(/\/[^/?]+(\?.*)?$/, `/${DB}$1`);

// ---------- helpers ----------
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const sid = (k) => { const h = '5eed5eed' + md5(k).slice(8); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
const rnd = (k) => parseInt(md5(k).slice(0, 8), 16) / 0x100000000; // deterministic 0..1
const NOW = Date.now();
const H = 3600e3, D = 24 * H, MIN = 60e3;
const TODAY = new Date(NOW + 5.5 * H).toISOString().slice(0, 10);
const day = (off) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + off * D).toISOString().slice(0, 10);
const ist = (off, hm) => Date.parse(`${day(off)}T${hm}:00+05:30`);           // IST wall clock -> epoch ms
const utc = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' '); // naive UTC (how the app stores timestamps)
const ago = (ms) => utc(NOW - ms);
const tz = (ms) => new Date(ms).toISOString();
const nice = (off) => new Date(`${day(off)}T00:00:00Z`).toUTCString().slice(0, 11).replace(',', '');
const pdfs = new Map(); // file name -> lines
const pdfUrl = (name, lines, fallback = null) => { if (!BASE) return fallback; pdfs.set(`${name}.pdf`, lines); return `${BASE}/demo-materials/${name}.pdf`; };

// ---------- content ----------
const FACULTY = {
  devesh: { email: 'devesh23193@iiitd.ac.in', designation: 'Professor', dept: 'Social Sciences and Humanities (SSH)', years: 14, rate: 2500 },
  karan: { email: 'parshjain.j@gmail.com', designation: 'Guest Lecturer', dept: 'Computer Science and Engineering (CSE)', years: 7, rate: 2000 },
  neha: { email: 'parshjain.j1@gmail.com', name: ['Neha', 'Sharma'], designation: 'Visiting Professor', dept: 'Human-Centered Design (HCD)', years: 11, rate: 2200 },
  arjun: { email: 'parshslox@gmail.com', name: ['Arjun', 'Mehta'], designation: 'Instructor', dept: 'Mathematics (Math)', years: 5, rate: 1800 },
};

const COURSES = [
  { code: 'COM101', old: 'COM', name: 'Business Communication', fac: 'devesh', desc: 'Professional writing, presentations, listening and workplace etiquette.',
    cats: ['Written', 'Verbal'], link: ['Plain language guidelines', 'https://en.wikipedia.org/wiki/Plain_language'],
    topics: ['Foundations of Business Communication', 'Writing Effective Emails', 'Presentation Skills', 'Active Listening Workshop', 'Report Writing', 'Negotiation Basics'] },
  { code: 'CSE101', old: 'IP', name: 'Introduction to Programming', fac: 'karan', desc: 'Programming fundamentals in Python with weekly hands-on practice.',
    cats: ['Concepts', 'Hands-on'], link: ['Official Python tutorial', 'https://docs.python.org/3/tutorial/'],
    topics: ['Variables and Data Types', 'Control Flow', 'Functions', 'Lists and Dictionaries', 'File Handling', 'Error Handling'] },
  { code: 'MTH101', old: 'LA', name: 'Linear Algebra', fac: 'arjun', desc: 'Vectors, matrices and the linear algebra used in data and AI work.',
    cats: ['Theory', 'Problem Solving'], link: ['Essence of Linear Algebra (video series)', 'https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab'],
    topics: ['Vectors', 'Matrices', 'Systems of Equations', 'Determinants', 'Eigenvalues and Eigenvectors', 'Orthogonality'] },
  { code: 'DES101', old: 'Course1', name: 'Design Thinking', fac: 'neha', desc: 'Human-centred design: empathise, define, ideate, prototype and test.',
    cats: ['Research', 'Prototyping'], link: ['Design thinking overview', 'https://en.wikipedia.org/wiki/Design_thinking'],
    topics: ['Empathy and User Research', 'Defining the Problem', 'Ideation Techniques', 'Rapid Prototyping', 'Usability Testing', 'Design Critique'] },
  { code: 'ENT201', name: 'Entrepreneurship and Innovation', fac: 'devesh', desc: 'From idea to venture: customer discovery, business models and pitching.',
    cats: ['Strategy', 'Pitching'], link: ['Business Model Canvas', 'https://en.wikipedia.org/wiki/Business_Model_Canvas'],
    topics: ['Opportunity Identification', 'Customer Discovery', 'Business Model Canvas', 'Building an MVP', 'Startup Finance', 'Pitch Practice'] },
  { code: 'DSC201', name: 'Data Analytics', fac: 'arjun', desc: 'Cleaning, exploring and visualising data to support decisions.',
    cats: ['Analysis', 'Visualisation'], link: ['pandas getting started', 'https://pandas.pydata.org/docs/getting_started/index.html'],
    topics: ['Data Cleaning', 'Exploratory Analysis', 'Descriptive Statistics', 'Data Visualisation', 'Dashboards', 'Case Study: Retail Data'] },
  { code: 'AIM201', name: 'AI Foundations', fac: 'karan', desc: 'Core ideas of machine learning and responsible use of AI tools.',
    cats: ['Concepts', 'Applications'], link: ['scikit-learn user guide', 'https://scikit-learn.org/stable/user_guide.html'],
    topics: ['What is Machine Learning', 'Supervised Learning', 'Model Evaluation', 'Neural Networks Intro', 'Prompting and LLMs', 'Responsible AI'] },
];

const SKILLS = { 'Written': 'Business Writing', 'Verbal': 'Public Speaking', 'Concepts': null, 'Hands-on': 'Python Programming', 'Theory': 'Mathematical Reasoning',
  'Problem Solving': 'Problem Solving', 'Research': 'User Research', 'Prototyping': 'Prototyping', 'Strategy': 'Business Strategy', 'Pitching': 'Pitching',
  'Analysis': 'Data Analysis', 'Visualisation': 'Data Visualisation', 'Applications': 'Applied AI' };

// existing student logins (att = share of classes attended) followed by sample students who cannot log in
const EXISTING = [
  { email: 'parsh23368@iiitd.ac.in', att: 0.97 },
  { email: 'priyanshu23406@iiitd.ac.in', att: 0.92 },
  { email: 'deveshr51432@gmail.com', att: 0.38, name: ['Devesh', 'Verma'] },
  { email: 'aamanprime@gmail.com', att: 0.83 },
  { email: 'priyanshupandey18112005@gmail.com', att: 0.7, name: ['Priyanshu', 'Singh'] },
  { email: 'priyanshupandeynov18@gmail.com', att: 0.88, name: ['Priyanshu', 'Rao'] },
];
const SAMPLE = [['Ananya', 'Gupta', 0.96], ['Rohan', 'Sharma', 0.78], ['Sneha', 'Iyer', 0.91], ['Aditya', 'Bansal', 0.62],
  ['Meera', 'Nair', 0.87], ['Karthik', 'Reddy', 0.8], ['Ishita', 'Banerjee', 0.94], ['Vikram', 'Chauhan', 0.72]]
  .map(([f, l, att]) => ({ email: `${f}.${l}@example.com`.toLowerCase(), name: [f, l], att, sample: true }));

const QUESTIONS = [
  ['Structure', 'rating', 'The session was well organised and followed a clear structure'],
  ['Structure', 'yes_no', 'The session started and ended on time'],
  ['Content', 'rating', 'The content was relevant and useful to me'],
  ['Content', 'rating', 'The difficulty level of the content was appropriate'],
  ['Faculty', 'rating', 'The instructor explained concepts clearly'],
  ['Faculty', 'yes_no', 'The instructor encouraged questions and participation'],
  ['Logistics', 'rating', 'The venue, audio/visual setup and Wi-Fi were adequate'],
  ['Engagement', 'mcq', 'How engaging was this session?'],
  ['General', 'text', 'What did you like most about this session?'],
  ['General', 'text', 'What could be improved?'],
];

const sql = postgres(url, { max: 1, onnotice: () => {} });
class DryRun extends Error {}

try {
  await sql.begin(async (t) => {
    const [{ db }] = await t`SELECT current_database() AS db`;
    if (db !== DB) throw new Error(`refusing to run against "${db}"`);
    const [cohort] = await t`SELECT id, label FROM core.cohorts WHERE schema_name = 'test_1'`;
    if (cohort?.label !== 'Test#1') throw new Error('cohort test_1 / "Test#1" not found');
    console.log(`${db}${PROD ? ' (PRODUCTION)' : ''} / ${cohort.label}  today=${TODAY}  [${COMMIT ? 'COMMIT' : 'DRY RUN'}]`);
    await t.unsafe('SET LOCAL search_path = test_1, core, public');
    await t.unsafe("SET LOCAL lock_timeout = '10s'");
    const insert = async (table, rows) => { for (let i = 0; i < rows.length; i += 500) await t`INSERT INTO ${t(table)} ${t(rows.slice(i, i + 500))}`; };

    // ---------- 1. clear previous activity ----------
    // central account rows of anyone who is also in another cohort: must come out of this script unchanged
    const sharedAccounts = async () => (await t`SELECT md5(coalesce(string_agg(a::text, '|' ORDER BY a.id), '')) AS h FROM core.accounts a
      WHERE EXISTS (SELECT 1 FROM core.cohort_memberships m JOIN core.accounts x ON x.id = m.account_id
        WHERE m.cohort_id <> ${cohort.id} AND coalesce(x.merged_into, x.id) = coalesce(a.merged_into, a.id))`)[0].h;
    const sharedBefore = await sharedAccounts();
    const handMade = async () => (await t.unsafe(`SELECT
        (SELECT count(*) FROM sessions WHERE id::text NOT LIKE '5eed5eed%')::int AS classes,
        (SELECT count(*) FROM attendance_records WHERE session_id::text NOT LIKE '5eed5eed%')::int AS attendance,
        (SELECT count(*) FROM feedback_responses WHERE session_id::text NOT LIKE '5eed5eed%')::int AS feedback,
        (SELECT count(*) FROM course_posts WHERE id::text NOT LIKE '5eed5eed%')::int AS posts,
        (SELECT count(*) FROM assignments WHERE id::text NOT LIKE '5eed5eed%')::int AS assignments,
        (SELECT count(*) FROM assignment_submissions WHERE assignment_id::text NOT LIKE '5eed5eed%')::int AS submissions`))[0];
    const keptBefore = await handMade();
    if (PROD) {
      const S = "(SELECT id FROM sessions WHERE id::text LIKE '5eed5eed%')";
      const A = "(SELECT id FROM assignments WHERE id::text LIKE '5eed5eed%')";
      const mine = "id::text LIKE '5eed5eed%'";
      await t.unsafe(`UPDATE notification_stream SET session_id = NULL WHERE session_id IN ${S}`); // keep real email history
      for (const q of [
        `notification_stream WHERE ${mine}`, `notifications WHERE ${mine} OR session_id IN ${S}`,
        `feedback_responses WHERE ${mine} OR session_id IN ${S}`, `qr_attendance_scans WHERE session_id IN ${S}`,
        `attendance_ping_logs WHERE session_id IN ${S}`, `attendance_records WHERE ${mine} OR session_id IN ${S}`,
        `student_attendance_marks WHERE session_id IN ${S}`, `session_skills WHERE session_id IN ${S}`,
        `session_faculty WHERE session_id IN ${S}`, `session_change_requests WHERE ${mine} OR session_id IN ${S}`,
        `leave_requests WHERE ${mine} OR session_id IN ${S}`, `faculty_leave WHERE ${mine}`,
        `course_posts WHERE ${mine} OR session_id IN ${S} OR assignment_id IN ${A}`, `session_materials WHERE ${mine} OR session_id IN ${S}`,
        `assignment_submissions WHERE ${mine} OR assignment_id IN ${A}`, `assignments WHERE ${mine}`, `sessions WHERE ${mine}`,
      ]) await t.unsafe(`DELETE FROM ${q}`);
    } else {
      for (const tb of ['notification_stream', 'notifications', 'feedback_responses', 'qr_attendance_scans', 'attendance_ping_logs',
        'attendance_records', 'student_attendance_marks', 'student_course_attendance', 'session_skills', 'session_faculty',
        'session_change_requests', 'leave_requests', 'faculty_leave', 'course_posts', 'session_materials',
        'assignment_submissions', 'assignments', 'sessions', 'feedback_questions', 'skills', 'categories', 'course_faculty']) {
        await t.unsafe(`DELETE FROM test_1.${tb}`);
      }
    }
    const [program] = await t`SELECT id FROM core.programs WHERE name = 'iPD-CP'`;
    if (!program) throw new Error('program iPD-CP not found');

    // ---------- 2. people ----------
    const [admin] = await t`SELECT id, email FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1`;
    const rename = async (id, name) => {
      const [{ elsewhere }] = await t`SELECT EXISTS (SELECT 1 FROM core.cohort_memberships m JOIN core.accounts x ON x.id = m.account_id,
        core.accounts me WHERE me.id = ${id} AND m.cohort_id <> ${cohort.id} AND coalesce(x.merged_into, x.id) = coalesce(me.merged_into, me.id)) AS elsewhere`;
      await t`UPDATE users SET first_name = ${name[0]}, last_name = ${name[1]}, updated_at = now() WHERE id = ${id}`;
      if (!elsewhere) await t`UPDATE core.accounts SET first_name = ${name[0]}, last_name = ${name[1]}, updated_at = now() WHERE id = ${id}`;
    };
    const fac = {};
    let bank = 0;
    for (const [key, f] of Object.entries(FACULTY)) {
      const [u] = await t`SELECT id, first_name, last_name FROM users WHERE lower(email) = ${f.email} AND role = 'faculty'`;
      if (!u) throw new Error(`faculty ${f.email} missing in test_1`);
      if (f.name) await rename(u.id, f.name);
      const name = f.name ? f.name.join(' ') : `${u.first_name} ${u.last_name}`;
      bank += 1;
      await t`UPDATE faculty SET designation = ${f.designation}, department = ${f.dept}, years_experience = ${f.years},
          honorarium_rate_per_hour = ${f.rate}, bank_account_number = coalesce(bank_account_number, ${'00000000000' + bank}),
          bank_account_holder = coalesce(bank_account_holder, ${name}), bank_ifsc_code = coalesce(bank_ifsc_code, 'DEMO0000001'),
          bank_branch = coalesce(bank_branch, 'Sample Branch (demo)') WHERE id = ${u.id}`;
      fac[key] = { id: u.id, name, email: f.email };
    }

    const students = [];
    for (const s of EXISTING) {
      const [u] = await t`SELECT id, first_name, last_name FROM users WHERE lower(email) = ${s.email} AND role = 'student'`;
      if (!u) { console.log(`  note: ${s.email} not in test_1, skipped`); continue; }
      if (s.name) await rename(u.id, s.name);
      students.push({ ...s, id: u.id, name: s.name || [u.first_name, u.last_name] });
    }
    for (const s of SAMPLE) {
      const id = sid('student:' + s.email);
      const noLogin = '!demo-data-account-no-login';
      await t`INSERT INTO core.accounts (id, email, password_hash, role, first_name, last_name, is_active)
        VALUES (${id}, ${s.email}, ${noLogin}, 'student', ${s.name[0]}, ${s.name[1]}, true) ON CONFLICT (id) DO NOTHING`;
      await t`INSERT INTO core.cohort_memberships (account_id, cohort_id, status, note)
        VALUES (${id}, ${cohort.id}, 'active', 'demo seed') ON CONFLICT DO NOTHING`;
      await t`INSERT INTO users (id, email, password_hash, role, first_name, last_name, is_active, cohort_id)
        VALUES (${id}, ${s.email}, ${noLogin}, 'student', ${s.name[0]}, ${s.name[1]}, true, ${cohort.id}) ON CONFLICT (id) DO NOTHING`;
      await t`INSERT INTO students (id, program_name, program_id) VALUES (${id}, 'iPD-CP', ${program.id}) ON CONFLICT (id) DO NOTHING`;
      // sample addresses are not real: keep the reminder / digest jobs from mailing them
      const off = { scheduleReminders: false, attendanceAlerts: false, assignmentDeadlines: false, feedbackRequests: false, gradeUpdates: false, systemAnnouncements: false };
      await t`UPDATE users SET preferences = ${t.json({ notifications: off })} WHERE id = ${id}`;
      students.push({ ...s, id });
    }
    let [{ n: roll }] = await t`SELECT greatest(coalesce(max(substring(roll_no FROM '[0-9]+$')::int), 0) + 1,
        (SELECT roll_no_next FROM core.cohorts WHERE id = ${cohort.id}))::int AS n FROM students`;
    for (const [i, s] of students.entries()) {
      const nn = String(i + 1).padStart(2, '0');
      s.device = 'demo-device-' + nn;
      s.verified = s.email !== 'vikram.chauhan@example.com'; // one pending MAC approval for the admin screen
      const [row] = await t`SELECT st.roll_no, st.enrollment_no, st.mac_address, a.enrollment_no AS account_enr
        FROM students st LEFT JOIN core.accounts a ON a.id = st.id WHERE st.id = ${s.id}`;
      const enr = row.enrollment_no || row.account_enr || `IPDCP/T1/0${nn}`; // never replace a real enrollment number
      const mac = row.mac_address || `02:00:5E:10:00:${nn}`;               // locally-administered range: matches no real device
      await t`UPDATE students SET enrollment_no = ${enr}, roll_no = ${row.roll_no || 'TEST-' + roll++}, program_name = 'iPD-CP',
          program_id = ${program.id}, mac_address = ${mac}, mac_verified = ${s.verified}, device_hash = coalesce(device_hash, ${s.device}) WHERE id = ${s.id}`;
      if (s.sample) await t`UPDATE core.accounts SET enrollment_no = ${enr} WHERE id = ${s.id}`;
    }
    const by = (email) => students.find((s) => s.email === email);
    const hero = by('parsh23368@iiitd.ac.in');

    // ---------- 3. venues, types, courses, categories, skills ----------
    const venueDefs = [['CiPD Room1', 'CiPD, Old Academic Block', '02:00:5E:20:00:01'], ['B001, RnD', 'R&D Block', '02:00:5E:20:00:02'], ['Seminar Hall', 'Library Building', '02:00:5E:20:00:03']];
    const venues = [];
    for (const [name, building, bssid] of venueDefs) {
      let [v] = await t`SELECT id, router_bssid FROM venues WHERE name = ${name}`;
      if (!v) [v] = await t`INSERT INTO venues (id, name, building) VALUES (${sid('venue:' + name)}, ${name}, ${building}) RETURNING id, router_bssid`;
      await t`UPDATE venues SET building = ${building}, router_bssid = coalesce(router_bssid, ${bssid}), is_active = true WHERE id = ${v.id}`;
      venues.push({ id: v.id, name });
    }
    await t`UPDATE session_types SET name = 'Lecture' WHERE name = 'ClassType1' AND NOT EXISTS (SELECT 1 FROM session_types WHERE name = 'Lecture')`;
    const types = {};
    for (const name of ['Lecture', 'Lab', 'Workshop', 'Tutorial', 'Guest Lecture']) {
      await t`INSERT INTO session_types (id, name) VALUES (${sid('type:' + name)}, ${name}) ON CONFLICT (name) DO NOTHING`;
      types[name] = (await t`SELECT id FROM session_types WHERE name = ${name}`)[0].id;
    }
    if (!PROD) await t`DELETE FROM session_types WHERE name = 'ClassType1'`;

    for (const c of COURSES) {
      const [found] = await t`SELECT id FROM courses WHERE code = ${c.code} OR name = ${c.old || c.name}`;
      c.id = found?.id || sid('course:' + c.code);
      if (found) await t`UPDATE courses SET name = ${c.name}, code = ${c.code}, description = ${c.desc}, program_id = ${program.id} WHERE id = ${c.id}`;
      else await t`INSERT INTO courses (id, name, code, description, program_id) VALUES (${c.id}, ${c.name}, ${c.code}, ${c.desc}, ${program.id})`;
    }
    for (const s of students) for (const c of COURSES) {
      await t`INSERT INTO course_enrollments (course_id, student_id) VALUES (${c.id}, ${s.id}) ON CONFLICT (course_id, student_id) DO NOTHING`;
    }
    for (const s of students.filter((x) => x.sample)) await t`UPDATE course_enrollments SET enrolled_at = ${ago(20 * D)} WHERE student_id = ${s.id}`;
    for (const c of COURSES) await t`INSERT INTO course_faculty (course_id, faculty_id) VALUES (${c.id}, ${fac[c.fac].id}) ON CONFLICT DO NOTHING`;
    for (const c of COURSES) {
      c.catRows = [];
      c.skills = [];
      for (const catName of c.cats) {
        await t`INSERT INTO categories (id, course_id, name) VALUES (${sid(`cat:${c.code}:${catName}`)}, ${c.id}, ${catName}) ON CONFLICT DO NOTHING`;
        const [cat] = await t`SELECT id, name FROM categories WHERE course_id = ${c.id} AND name = ${catName}`;
        c.catRows.push(cat);
        const name = SKILLS[catName] || `${c.name} Fundamentals`;
        await t`INSERT INTO skills (id, name, category_id, details) VALUES (${sid('skill:' + name)}, ${name}, ${cat.id},
          ${`${name}: assessed through ${c.name} classes and assignments.`}) ON CONFLICT DO NOTHING`;
        c.skills.push((await t`SELECT id FROM skills WHERE name = ${name}`)[0].id);
      }
    }

    // ---------- 4. classes: 3 a day from -5 to +5, 4 today ----------
    const SLOTS = [['09:30', '11:00'], ['11:15', '12:45'], ['14:00', '15:30'], ['16:00', '17:30']];
    const sessions = [];
    const used = {};
    let k = 0;
    for (let off = -5; off <= 5; off++) {
      for (let slot = 0; slot < (off === 0 ? 4 : 3); slot++, k++) {
        const c = COURSES[k % COURSES.length];
        const n = (used[c.code] = (used[c.code] || 0) + 1);
        const [st, et] = SLOTS[slot];
        const t0 = ist(off, st), t1 = ist(off, et);
        const cancelled = off === 2 && slot === 1;
        const type = off === 4 && slot === 2 ? 'Guest Lecture' : slot === 2 ? (off % 2 ? 'Workshop' : 'Lab') : slot === 3 ? 'Tutorial' : 'Lecture';
        const faculty = [fac[c.fac]];
        if (type === 'Workshop' || type === 'Guest Lecture') faculty.push(c.fac === 'neha' ? fac.devesh : fac.neha); // co-taught
        sessions.push({
          id: sid(`session:${off}:${slot}`), off, slot, st, et, t0, t1, c, type, faculty, n,
          title: c.topics[(n - 1) % c.topics.length], venue: venues[(slot + k) % venues.length], cat: c.catRows[n % 2],
          status: cancelled ? 'cancelled' : t1 <= NOW ? 'completed' : 'scheduled',
          live: !cancelled && t0 <= NOW && NOW < t1,
        });
      }
    }
    const done = sessions.filter((s) => s.status === 'completed');
    const upcoming = sessions.filter((s) => s.status === 'scheduled' && s.t0 > NOW);
    // yesterday's last class: attendance done, feedback NOT rolled out yet (to demonstrate "roll out feedback")
    const noRollout = done.filter((s) => s.off === -1).at(-1);
    for (const s of sessions) {
      s.deadline = s.status === 'completed' && s.off >= -2 ? tz(NOW + (s.off === -2 ? 1 : 2) * D) : null;
    }
    await insert('sessions', sessions.map((s) => ({
      id: s.id, course_id: s.c.id, faculty_id: s.faculty[0].id, title: s.title, venue_id: s.venue.id, session_date: day(s.off),
      start_time: s.st, end_time: s.et, status: s.status, created_by: admin.id, created_at: ago(7 * D - (s.off + 5) * H),
      feedback_deadline: s.deadline, session_type_id: types[s.type], category_id: s.cat.id,
    })));
    await insert('session_faculty', sessions.flatMap((s) => s.faculty.map((f, i) => ({ session_id: s.id, faculty_id: f.id, position: i }))));
    await insert('session_skills', sessions.map((s) => ({ session_id: s.id, skill_id: s.c.skills[s.n % 2] })));

    // ---------- 5. student leave, attendance (QR based), ping log ----------
    const at = (off, slot) => sessions.find((s) => s.off === off && s.slot === slot);
    const leaves = [
      ['parsh23368@iiitd.ac.in', at(-4, 1), 'approved', 'Representing the college at a hackathon', 'Approved. All the best!'],
      ['aamanprime@gmail.com', at(-2, 0), 'approved', 'Fever, doctor\'s note attached', 'Get well soon'],
      ['deveshr51432@gmail.com', at(-1, 1), 'rejected', 'Family function', 'Not a valid reason for missing class'],
      ['priyanshupandey18112005@gmail.com', at(1, 0), 'pending', 'Medical appointment', null],
      ['ananya.gupta@example.com', at(3, 2), 'pending', 'Travelling for a family wedding', null],
      ['parsh23368@iiitd.ac.in', at(5, 0), 'pending', 'Placement interview', null],
    ].filter(([email]) => by(email));
    await insert('leave_requests', leaves.map(([email, s, status, reason, notes], i) => ({
      id: sid('leave:' + i), student_id: by(email).id, leave_date: day(s.off), session_id: s.id, reason, status,
      reviewed_by: status === 'pending' ? null : admin.id, reviewed_at: status === 'pending' ? null : tz(Math.min(s.t0 - 12 * H, NOW - H)),
      admin_notes: notes, created_at: tz(Math.min(s.t0 - D, NOW - 2 * H)),
    })));
    const onLeave = new Set(leaves.filter((l) => l[2] === 'approved').map((l) => `${by(l[0]).id}:${l[1].id}`));
    const penaltySession = done.find((s) => s.c.code === 'MTH101');
    const overrideSession = done.find((s) => s.off === -2 && s.slot === 2);

    const records = [], scans = [], pings = [];
    for (const s of [...done, ...sessions.filter((x) => x.live)]) {
      for (const st of students) {
        const key = `${st.email}:${s.off}:${s.slot}`;
        const leave = onLeave.has(`${st.id}:${s.id}`);
        let attended = !leave && rnd('att:' + key) < st.att;
        const r = rnd('qr:' + key);
        let phases = !attended ? [] : r < 0.72 ? ['start', 'end'] : r < 0.9 ? ['start'] : ['end'];
        if (s.live) phases = phases.filter((p) => p === 'start');
        const penalty = st.email === 'deveshr51432@gmail.com' && s === penaltySession;
        if (st.email === 'deveshr51432@gmail.com' && s.c === penaltySession?.c) phases = [];
        const override = st.email === 'rohan.sharma@example.com' && s === overrideSession;
        if (penalty || override) phases = [];
        if (s.live && !phases.length) continue;
        attended = phases.length > 0;
        const points = penalty ? -2 : override ? 5 : phases.reduce((a, p) => a + (p === 'start' ? 5 : 2), 0);
        records.push({
          id: sid('att:' + key), session_id: s.id, student_id: st.id,
          status: points > 0 ? 'present' : leave ? 'leave' : 'absent', points, ping_count: override ? 16 : 0,
          calculated_at: utc(Math.min(s.t1 + 15 * MIN, NOW)),
          first_seen_at: override ? utc(s.t0 + 4 * MIN) : null, last_seen_at: override ? utc(s.t1 - 3 * MIN) : null,
          duration_minutes: override ? 83 : 0, avg_signal_strength: override ? -58 : 0,
          admin_override: override || penalty, override_by: override || penalty ? admin.email : null,
          penalty, penalty_reason: penalty ? 'Attendance marked by proxy; student was not in class' : null,
        });
        for (const p of phases) {
          scans.push({ session_id: s.id, student_id: st.id, phase: p,
            scanned_at: tz(p === 'start' ? s.t0 - (1 + Math.floor(rnd('s' + key) * 3)) * MIN : s.t1 + (1 + Math.floor(rnd('e' + key) * 9)) * MIN) });
        }
        if (attended && s.off >= -2) {
          for (let m = 3; m < 90 && s.t0 + m * MIN < NOW; m += 15) {
            pings.push({ session_id: s.id, student_id: st.id, device_hash: st.device, bssid: '02:00:5E:20:00:01',
              signal_strength: -45 - Math.floor(rnd(`p${m}:${key}`) * 25), ping_time: tz(s.t0 + m * MIN) });
          }
        }
      }
    }
    await insert('attendance_records', records);
    await insert('qr_attendance_scans', scans);
    await insert('attendance_ping_logs', pings);

    // ---------- 6. feedback ----------
    const questions = QUESTIONS.map(([category, type, question], i) => ({ id: sid('fq:' + (i + 1)), category, type, question, active: true, created_at: utc(NOW - 14 * D + i * 1000) }));
    for (const q of questions) await t`INSERT INTO feedback_questions ${t(q)} ON CONFLICT (id) DO UPDATE
      SET category = excluded.category, type = excluded.type, question = excluded.question, active = true`;
    const present = new Set(records.filter((r) => r.status === 'present').map((r) => `${r.session_id}:${r.student_id}`));
    const pick = (list, key) => list[Math.floor(rnd(key) * list.length)];
    const responses = [], submitted = new Set();
    for (const s of done) {
      if (s === noRollout) continue;
      for (const st of students) {
        if (!present.has(`${s.id}:${st.id}`)) continue;
        const key = `${st.email}:${s.off}:${s.slot}`;
        if (st === hero ? s.off >= -1 : rnd('fb:' + key) > (s.off >= -1 ? 0.45 : 0.75)) continue; // hero has forms waiting
        submitted.add(`${s.id}:${st.id}`);
        for (const [i, q] of questions.entries()) {
          const r = rnd(`r${i}:${key}`);
          responses.push({
            id: sid(`fr:${i}:${key}`), session_id: s.id, student_id: st.id, question_id: q.id,
            rating: q.type === 'rating' ? (r < 0.06 ? 2 : r < 0.2 ? 3 : r < 0.6 ? 4 : 5) : null,
            yes_no: q.type === 'yes_no' ? r > 0.1 : null,
            text_answer: q.type === 'mcq' ? (r < 0.45 ? 'Highly Engaging' : r < 0.85 ? 'Engaging' : 'Average')
              : q.type !== 'text' ? null
              : i === 8 ? pick(['Clear real-world examples', 'Good pace and structure', 'The hands-on exercise', 'The Q&A at the end', 'Group discussion was lively'], key)
              : pick(['More practice problems please', 'Share slides before class', 'Slightly slower pace', 'A short break would help', 'Nothing, it was great'], 'i' + key),
            submitted_at: utc(Math.min(s.t1 + (1 + r * 5) * H, NOW - 5 * MIN)),
          });
        }
      }
    }
    await insert('feedback_responses', responses);

    // ---------- 7. assignments and submissions ----------
    const assignments = [], submissions = [];
    COURSES.forEach((c, i) => {
      const topic = (j) => c.topics[j];
      const defs = [
        { k: 'a', title: `Assignment 1: ${topic(0)}`, due: -1 - (i % 3), marks: 20, late: false, made: 6 },
        { k: 'b', title: `Assignment 2: ${topic(2)}`, due: 1 + (i % 5), marks: 25, late: true, made: 1 },
      ];
      for (const a of defs) {
        const descr = `Apply what we covered in "${topic(a.k === 'a' ? 0 : 2)}". Submit a single PDF (max 2 pages).`;
        const file = pdfUrl(`${c.code}-assignment-${a.k}`, [c.name, a.title, '', descr, '', `Maximum marks: ${a.marks}`, `Due: ${nice(a.due)}, 11:59 PM`]);
        const row = { id: sid(`asg:${c.code}:${a.k}`), course_id: c.id, faculty_id: fac[c.fac].id, title: a.title, description: descr,
          due_date: `${day(a.due)} 23:59:00`, created_at: ago(a.made * D - i * MIN), total_marks: a.marks, file_url: file, allow_late: a.late };
        assignments.push(row);
        for (const st of students) {
          const key = `sub:${row.id}:${st.email}`;
          const submits = st === hero ? (a.k === 'a' || i % 3 === 0) : rnd(key) < (a.k === 'a' ? st.att : 0.4);
          if (!submits) continue;
          const graded = a.k === 'a' && (st === hero || rnd('g' + key) < 0.85);
          const score = Math.round(a.marks * (st === hero ? 0.85 + rnd(key) * 0.12 : 0.55 + rnd('m' + key) * 0.4));
          const when = a.k === 'a' ? Math.min(ist(a.due, '18:00'), NOW - D) : NOW - (2 + rnd(key) * 18) * H;
          submissions.push({
            id: sid(key), assignment_id: row.id, student_id: st.id,
            file_url: pdfUrl('sample-submission', ['Sample student submission', '', 'This file stands in for uploaded coursework in the demo.'], SAMPLE_PDF),
            submitted_at: utc(when), grade: graded ? score : null,
            feedback: graded ? pick(['Well structured and clear.', 'Good work; add one more example.', 'Solid attempt, check the edge cases.', 'Excellent analysis.', 'Expand your conclusion next time.'], 'f' + key) : null,
            graded_at: graded ? utc(Math.min(when + 20 * H, NOW - 2 * H)) : null, graded_by: graded ? fac[c.fac].id : null,
          });
        }
      }
    });
    await insert('assignments', assignments);
    await insert('assignment_submissions', submissions);

    // ---------- 8. course material and classroom posts ----------
    const materials = [], posts = [];
    const post = (p) => posts.push({ body: null, file_url: null, file_bucket: null, file_type: null, link_url: null, session_id: null,
      assignment_id: null, pinned: false, legacy_material_id: null, ...p, created_at: p.created_at, updated_at: p.created_at });
    for (const s of sessions) {
      if (s.status === 'cancelled') continue;
      const past = s.t0 <= NOW;
      const kind = past ? 'notes' : 'preread';
      const title = `${past ? 'Class notes' : 'Pre-read'}: ${s.title}`;
      const body = past ? `Notes and key takeaways from the class on ${nice(s.off)}.` : `Please go through this before the class on ${nice(s.off)} at ${s.st}.`;
      const file = pdfUrl(`${s.c.code}-${s.n}-${kind}`, [s.c.name, title, '', body, '', 'Key points',
        `- What "${s.title}" means and why it matters`, '- Two worked examples', '- Three questions to think about', '', `Faculty: ${s.faculty[0].name}`]);
      const reading = file ? null : `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(s.title)}`;
      const created = past ? utc(Math.min(s.t1 + H, NOW - 5 * MIN)) : ago((6 + s.off * 3 + s.slot) * H);
      const mid = sid('mat:' + s.id);
      materials.push({ id: mid, session_id: s.id, uploaded_by: s.faculty[0].id, title, file_url: file || reading, created_at: created, content: body, file_type: file ? 'pdf' : 'link', course_id: s.c.id, faculty_id: s.faculty[0].id });
      post({ id: sid('post:mat:' + s.id), course_id: s.c.id, author_id: s.faculty[0].id, type: 'material', title, body, file_url: file, file_type: file ? 'pdf' : null, link_url: reading, session_id: s.id, legacy_material_id: mid, created_at: created });
    }
    COURSES.forEach((c, i) => {
      const next = upcoming.find((s) => s.c === c);
      const base = { course_id: c.id, author_id: fac[c.fac].id };
      post({ ...base, id: sid('post:welcome:' + c.code), type: 'announcement', title: `Welcome to ${c.name}`, pinned: true, created_at: ago(8 * D - i * MIN),
        body: `${c.desc}\nEvaluation: attendance and participation 30%, assignments 40%, final project 30%.` });
      if (next) post({ ...base, id: sid('post:next:' + c.code), type: 'announcement', title: `Next class: ${next.title}`, created_at: ago((3 + i) * H),
        body: `We meet on ${nice(next.off)} at ${next.st} in ${next.venue.name}. The pre-read is posted below.` });
      post({ ...base, id: sid('post:link:' + c.code), type: 'link', title: c.link[0], body: 'Recommended reading for this module.', link_url: c.link[1], created_at: ago(4 * D - i * MIN) });
    });
    for (const a of assignments) {
      post({ id: sid('post:' + a.id), course_id: a.course_id, author_id: a.faculty_id, type: 'assignment', title: a.title, body: a.description, file_url: a.file_url, file_type: a.file_url ? 'pdf' : null, assignment_id: a.id, created_at: a.created_at });
    }
    await insert('session_materials', materials);
    await insert('course_posts', posts);

    // ---------- 9. faculty requests and leave ----------
    const cancelledS = sessions.find((s) => s.status === 'cancelled');
    const requests = [
      [cancelledS, 'cancel', 'approved', 'Invigilation duty at that time', 'Approved, students notified'],
      [at(3, 0), 'reschedule', 'pending', 'Clash with a department review meeting', null],
      [at(4, 1), 'cancel', 'pending', 'Travelling for a conference', null],
      [at(1, 2), 'reschedule', 'rejected', 'Prefer an earlier slot', 'No room available at that time'],
    ];
    await insert('session_change_requests', requests.map(([s, kind, status, reason, notes], i) => ({
      id: sid('scr:' + i), session_id: s.id, faculty_id: s.faculty[0].id, kind,
      proposed_date: kind === 'reschedule' ? day(s.off + 3) : null, proposed_start: kind === 'reschedule' ? '16:00' : null,
      proposed_end: kind === 'reschedule' ? '17:30' : null, reason, status, admin_notes: notes,
      decided_by: status === 'pending' ? null : admin.id, decided_at: status === 'pending' ? null : tz(NOW - 5 * H), created_at: tz(NOW - D + i * MIN),
    })));
    await insert('faculty_leave', [['neha', 8, 9, 'Personal work', 'pending', null], ['devesh', 7, 7, 'Attending a faculty workshop', 'approved', 'Approved'],
      ['arjun', 6, 6, 'Family commitment', 'rejected', 'Mid-term week, please pick another date']].map(([f, from, to, reason, status, notes]) => ({
      id: sid('fleave:' + f), faculty_id: fac[f].id, from_date: day(from), to_date: day(to), reason, status, admin_notes: notes,
      reviewed_by: status === 'pending' ? null : admin.id, reviewed_at: status === 'pending' ? null : tz(NOW - D), created_at: tz(NOW - 2 * D),
    })));

    // ---------- 10. in-app notifications and email history ----------
    const notes = [];
    const note = (key, recipient_id, type, title, message, extra = {}) => notes.push({ id: sid('n:' + key), recipient_id, type, title, message,
      course_id: null, session_id: null, is_read: false, sent_by: null, created_at: ago(H), ...extra });
    for (const s of done.filter((x) => x.off >= -2 && x !== noRollout)) {
      for (const st of students) {
        if (!present.has(`${s.id}:${st.id}`) || submitted.has(`${s.id}:${st.id}`)) continue;
        note(`fb:${s.id}:${st.id}`, st.id, 'feedback_available', `📝 Feedback: ${s.c.name}`, `Your feedback form for "${s.title}" is ready. Submit it before the deadline.`,
          { course_id: s.c.id, session_id: s.id, created_at: utc(Math.min(s.t1 + 20 * MIN, NOW - MIN)) });
      }
    }
    for (const st of students) {
      for (const c of COURSES) {
        const ids = new Set(done.filter((s) => s.c === c).map((s) => s.id));
        const mine = records.filter((r) => r.student_id === st.id && ids.has(r.session_id) && r.status !== 'leave');
        const pct = mine.length ? Math.round((100 * mine.filter((r) => r.status === 'present').length) / mine.length) : 100;
        if (mine.length > 1 && pct < 75) note(`warn:${st.id}:${c.code}`, st.id, 'attendance_warning', `⚠️ Low attendance: ${c.name}`,
          `Your attendance in ${c.name} is ${pct}%. A minimum of 75% is required.`, { course_id: c.id, created_at: ago(3 * H) });
      }
      for (const a of assignments.filter((x) => x.created_at > ago(2 * D))) {
        const c = COURSES.find((x) => x.id === a.course_id);
        note(`asg:${a.id}:${st.id}`, st.id, 'assignment_posted', `New assignment: ${c.name}`, `${a.title} (due ${a.due_date.slice(0, 16)})`,
          { course_id: c.id, sent_by: a.faculty_id, created_at: a.created_at });
      }
      for (const s of upcoming.filter((x) => x.off === 1)) {
        note(`pre:${s.id}:${st.id}`, st.id, 'material_posted', `New material: ${s.c.name}`, `Pre-read: ${s.title}`,
          { course_id: s.c.id, session_id: s.id, sent_by: s.faculty[0].id, created_at: ago(5 * H) });
      }
    }
    for (const sub of submissions.filter((x) => x.grade !== null)) {
      const a = assignments.find((x) => x.id === sub.assignment_id);
      note('grade:' + sub.id, sub.student_id, 'grade_update', `Grade posted: ${a.title}`, `You scored ${sub.grade}/${a.total_marks}. ${sub.feedback}`,
        { course_id: a.course_id, sent_by: sub.graded_by, created_at: sub.graded_at, is_read: rnd('read' + sub.id) < 0.5 });
    }
    for (const s of upcoming.filter((x) => x.off <= 1)) {
      for (const r of [...students, ...s.faculty]) {
        note(`rem:${s.id}:${r.id}`, r.id, 'class_reminder', `⏰ Class ${s.off ? 'tomorrow' : 'today'}: ${s.title}`,
          `${s.c.name} on ${nice(s.off)} at ${s.st} in ${s.venue.name}.`, { course_id: s.c.id, session_id: s.id, created_at: ago(30 * MIN) });
      }
    }
    for (const r of [...students, ...cancelledS.faculty]) {
      note(`cancel:${r.id}`, r.id, 'schedule_change', `❌ Class cancelled: ${cancelledS.title}`,
        `${cancelledS.c.name} on ${nice(cancelledS.off)} at ${cancelledS.st} has been cancelled.`,
        { course_id: cancelledS.c.id, session_id: cancelledS.id, sent_by: admin.id, created_at: ago(5 * H) });
    }
    await insert('notifications', notes);

    const outbox = [];
    const mail = (event, s, st, hoursAgo, failed) => {
      const when = tz(NOW - hoursAgo * H);
      outbox.push({ id: sid(`mail:${event}:${st.id}`), dedupe_key: `demo:${event}:${st.id}`, event_type: event, channel: 'email', recipient_id: st.id,
        recipient_email: st.email, recipient_name: st.name.join(' '), payload: t.json({ demo: true, session_title: s.title, course_name: s.c.name }),
        status: failed ? 'failed' : 'sent', attempts: failed ? 3 : 1, available_at: when, sent_at: failed ? null : when,
        last_error: failed ? 'Sample error: recipient mailbox unavailable' : null, created_at: when, updated_at: when, session_id: s.id });
    };
    students.forEach((st, i) => {
      mail('class_reminder', upcoming.find((s) => s.off === 1), st, 1, i === 9);
      mail('feedback_available', done.at(-1), st, 20, i === 12);
      mail('weekly_schedule', sessions[0], st, 120, false);
    });
    await insert('notification_stream', outbox);

    // ---------- 11. settings and cohort details ----------
    await t`INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`;
    await t`UPDATE core.cohorts SET program = 'iPD-CP', ends_on = ${day(90)}, roll_no_next = greatest(roll_no_next, ${roll}), updated_at = now() WHERE id = ${cohort.id}`;
    await t`NOTIFY cohorts_changed, 'test_1-demo-seed'`;

    // ---------- checks ----------
    const [chk] = await t`SELECT
      (SELECT count(*) FROM notification_stream WHERE status NOT IN ('sent','failed'))::int AS emails_waiting_to_send,
      (SELECT count(*) FROM attendance_records a WHERE NOT a.admin_override AND NOT a.penalty AND a.points <> coalesce(
         (SELECT sum(CASE q.phase WHEN 'start' THEN 5 ELSE 2 END) FROM qr_attendance_scans q WHERE q.session_id = a.session_id AND q.student_id = a.student_id), 0))::int AS points_not_matching_qr,
      (SELECT count(*) FROM sessions s WHERE NOT EXISTS (SELECT 1 FROM session_faculty f WHERE f.session_id = s.id))::int AS classes_without_faculty`;
    console.log('checks (all must be 0):', chk);
    if ((await sharedAccounts()) !== sharedBefore) throw new Error('an account shared with another cohort would change');
    console.log('accounts shared with other cohorts: unchanged');
    if (PROD) {
      const keptAfter = await handMade();
      console.log('hand-made rows before / after:', JSON.stringify(keptBefore), JSON.stringify(keptAfter));
      if (JSON.stringify(keptBefore) !== JSON.stringify(keptAfter)) throw new Error('hand-made rows would change');
    }
    if (Object.values(chk).some(Boolean)) throw new Error('consistency check failed');
    const counts = {};
    for (const tb of ['users', 'courses', 'course_enrollments', 'sessions', 'attendance_records', 'qr_attendance_scans', 'attendance_ping_logs', 'leave_requests',
      'feedback_responses', 'assignments', 'assignment_submissions', 'session_materials', 'course_posts', 'session_change_requests', 'faculty_leave', 'notifications', 'notification_stream']) {
      counts[tb] = (await t.unsafe(`SELECT count(*)::int AS n FROM test_1.${tb}`))[0].n;
    }
    console.log(counts);
    console.table(await t`SELECT session_date::text AS date, count(*)::int AS classes, count(*) FILTER (WHERE status = 'completed')::int AS completed,
      count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled FROM sessions GROUP BY 1 ORDER BY 1`);
    if (!COMMIT) throw new DryRun();
  });

  // sample PDFs served by the app from public/demo-materials
  if (!pdfs.size) console.log('COMMITTED.');
  else {
  const dir = path.join(ROOT, 'public', 'demo-materials');
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, lines] of pdfs) fs.writeFileSync(path.join(dir, name), makePdf(lines));
  console.log(`COMMITTED. ${pdfs.size} sample PDFs written to public/demo-materials`);
  }
} catch (e) {
  if (e instanceof DryRun) console.log('DRY RUN OK - rolled back, nothing written.');
  else { console.error('ABORTED, rolled back:', e.message); process.exitCode = 1; }
} finally {
  await sql.end();
}

/** One-page A4 PDF with plain Helvetica text. First line is the heading. */
function makePdf(lines) {
  const esc = (s) => s.replace(/[^\x20-\x7e]/g, '-').replace(/([\\()])/g, '\\$1');
  const wrapped = lines.flatMap((l) => l.match(/.{1,85}(\s|$)|.{1,85}/g) || ['']);
  const text = wrapped.map((l, i) => `BT /F1 ${i ? 12 : 20} Tf 56 ${780 - i * 22} Td (${esc(l.trimEnd())}) Tj ET`).join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
  return out + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}
