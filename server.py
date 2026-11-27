import hashlib
from contextlib import contextmanager
import hmac
import json
import mimetypes
import os
import secrets
import sqlite3
import sys
from datetime import date
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get('NOTICE_DB_PATH', ROOT / 'notice_board.db'))
SESSIONS = {}
SEED = [
    ('End semester examination form submission', 'Complete your end semester examination form through the student portal. Review your course details carefully before submitting and contact your department office if you need assistance.', 'Student Affairs', 'Examination', '2026-11-17', '2026-11-30', 1),
    ('Innovation and project showcase', 'Visit student project demonstrations across robotics, software, and design. Meet faculty mentors, explore ongoing work, and learn how to join a project team. All ABES students are welcome.', 'Computer Science and Engineering', 'Events', '2026-11-16', '2026-11-28', 1),
    ('End semester examination schedule', 'The provisional examination schedule is available on the student portal. Check your course schedule and report any clashes to your department office by November 24.', 'Computer Science and Engineering', 'Examination', '2026-11-15', '2026-12-10', 0),
    ('Merit scholarship applications', 'Eligible students may apply for the merit scholarship through the student portal. Review the eligibility criteria and submit your current marksheet and supporting documents before the deadline.', 'Student Affairs', 'Scholarship', '2026-11-13', '2026-11-27', 0),
    ('Design thinking workshop', 'Join the faculty team for a hands-on workshop on human-centered design. Bring a laptop and one challenge you would like to solve. Registration is limited; reserve your place through the student portal.', 'Mechanical Engineering', 'Events', '2026-11-11', '2026-11-25', 0),
    ('Campus network maintenance', 'Scheduled network maintenance may briefly interrupt Wi-Fi in select campus buildings. Please save your work in advance. Thank you for your patience.', 'Information Technology', 'General', '2026-11-10', '', 0),
]

def connect():
    db = sqlite3.connect(DB_PATH, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys = ON')
    return db

@contextmanager
def connection():
    db = connect()
    try:
        with db:
            yield db
    finally:
        db.close()

def initialize():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connection() as db:
        db.executescript('''
            CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash BLOB NOT NULL, password_salt BLOB NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
            CREATE TABLE IF NOT EXISTS notices (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 100), details TEXT NOT NULL CHECK(length(details) BETWEEN 1 AND 2000), department TEXT NOT NULL, category TEXT NOT NULL, date_posted TEXT NOT NULL, expiry_date TEXT NOT NULL DEFAULT '', pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
            CREATE INDEX IF NOT EXISTS idx_notices_dates ON notices(date_posted DESC);
        ''')
        if db.execute('SELECT COUNT(*) FROM notices').fetchone()[0] == 0:
            db.executemany('INSERT INTO notices(title,details,department,category,date_posted,expiry_date,pinned) VALUES(?,?,?,?,?,?,?)', SEED)

def notice(row):
    return {'id': row['id'], 'title': row['title'], 'details': row['details'], 'department': row['department'], 'category': row['category'], 'datePosted': row['date_posted'], 'expiryDate': row['expiry_date'], 'pinned': bool(row['pinned'])}

class Handler(BaseHTTPRequestHandler):
    server_version = 'CampusNoticeBoard/1.0'
    def log_message(self, fmt, *args):
        print('%s - %s' % (self.address_string(), fmt % args))
    def send_json(self, code, value, cookie=None):
        payload = json.dumps(value).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if cookie is not None: self.send_header('Set-Cookie', cookie)
        self.end_headers()
        self.wfile.write(payload)
    def body(self):
        size = int(self.headers.get('Content-Length', '0'))
        if size > 20000: raise ValueError('Request is too large')
        return json.loads(self.rfile.read(size) or b'{}')
    def session_user(self):
        cookies = SimpleCookie(self.headers.get('Cookie', ''))
        morsel = cookies.get('notice_session')
        return SESSIONS.get(morsel.value) if morsel else None
    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/api/status':
            with connection() as db: count = db.execute('SELECT COUNT(*) FROM admins').fetchone()[0]
            self.send_json(200, {'initialized': bool(count), 'authenticated': bool(self.session_user())}); return
        if path == '/api/notices':
            with connection() as db:
                rows = db.execute('SELECT * FROM notices WHERE expiry_date = ? OR expiry_date = ? OR expiry_date >= ? ORDER BY pinned DESC, date_posted DESC, id DESC', ('', '0000-00-00', date.today().isoformat())).fetchall()
            self.send_json(200, [notice(row) for row in rows]); return
        self.send_static(path)
    def send_static(self, url_path):
        build_dir = (ROOT / 'dist').resolve()
        relative = unquote(url_path).lstrip('/') or 'index.html'
        target = (build_dir / relative).resolve()
        if not target.is_relative_to(build_dir) or not target.is_file():
            target = build_dir / 'index.html'
        if not target.is_file():
            self.send_json(503, {'error': 'Website files are missing. Run npm run build, then restart the server.'})
            return
        payload = target.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', mimetypes.guess_type(target.name)[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(payload)
    def do_POST(self):
        path = urlparse(self.path).path
        try: data = self.body()
        except (ValueError, json.JSONDecodeError): self.send_json(400, {'error': 'Please provide valid form data.'}); return
        if path == '/api/setup':
            username, password = str(data.get('username','')).strip(), str(data.get('password',''))
            if len(username) < 3 or len(username) > 40 or len(password) < 10:
                self.send_json(400, {'error': 'Use a username of 3–40 characters and a password with at least 10 characters.'}); return
            salt = secrets.token_bytes(16); digest = hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 310000)
            try:
                with connection() as db: db.execute('INSERT INTO admins(username,password_hash,password_salt) VALUES(?,?,?)', (username, digest, salt))
            except sqlite3.IntegrityError:
                self.send_json(409, {'error': 'Admin setup is already complete.'}); return
            token = secrets.token_urlsafe(32); SESSIONS[token] = username
            self.send_json(200, {'ok': True, 'username': username}, 'notice_session=%s; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800' % token); return
        if path == '/api/login':
            username, password = str(data.get('username','')).strip(), str(data.get('password',''))
            with connection() as db: row = db.execute('SELECT * FROM admins WHERE username=?', (username,)).fetchone()
            if not row or not hmac.compare_digest(row['password_hash'], hashlib.pbkdf2_hmac('sha256', password.encode(), row['password_salt'], 310000)):
                self.send_json(401, {'error': 'Username or password is incorrect.'}); return
            token = secrets.token_urlsafe(32); SESSIONS[token] = username
            self.send_json(200, {'ok': True, 'username': username}, 'notice_session=%s; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800' % token); return
        if path == '/api/logout':
            cookies = SimpleCookie(self.headers.get('Cookie','')); item = cookies.get('notice_session')
            if item: SESSIONS.pop(item.value, None)
            self.send_json(200, {'ok': True}, 'notice_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return
        if path == '/api/notices':
            if not self.session_user(): self.send_json(401, {'error': 'Sign in to manage notices.'}); return
            try:
                values = self.validate_notice(data, creating=True)
                with connection() as db:
                    cur = db.execute('INSERT INTO notices(title,details,department,category,date_posted,expiry_date,pinned) VALUES(?,?,?,?,?,?,?)', values)
                    row = db.execute('SELECT * FROM notices WHERE id=?', (cur.lastrowid,)).fetchone()
                self.send_json(201, notice(row))
            except ValueError as exc: self.send_json(400, {'error': str(exc)})
            return
        self.send_json(404, {'error': 'Not found'})
    def do_PUT(self):
        parts = urlparse(self.path).path.strip('/').split('/')
        if len(parts) != 3 or parts[:2] != ['api','notices']:
            self.send_json(404, {'error': 'Not found'}); return
        if not self.session_user(): self.send_json(401, {'error': 'Sign in to manage notices.'}); return
        try:
            data = self.body(); values = self.validate_notice(data, creating=False); notice_id = int(parts[2])
            with connection() as db:
                cur = db.execute('UPDATE notices SET title=?,details=?,department=?,category=?,expiry_date=?,pinned=? WHERE id=?', (*values, notice_id))
                row = db.execute('SELECT * FROM notices WHERE id=?', (notice_id,)).fetchone()
            if not cur.rowcount: self.send_json(404, {'error': 'Notice not found.'})
            else: self.send_json(200, notice(row))
        except (ValueError, TypeError) as exc: self.send_json(400, {'error': str(exc) or 'Invalid notice ID.'})
    def do_DELETE(self):
        parts = urlparse(self.path).path.strip('/').split('/')
        if len(parts) != 3 or parts[:2] != ['api','notices']:
            self.send_json(404, {'error': 'Not found'}); return
        if not self.session_user(): self.send_json(401, {'error': 'Sign in to manage notices.'}); return
        try:
            with connection() as db: cur = db.execute('DELETE FROM notices WHERE id=?', (int(parts[2]),))
            self.send_json(200 if cur.rowcount else 404, {'ok': bool(cur.rowcount)})
        except ValueError: self.send_json(400, {'error': 'Invalid notice ID.'})
    def validate_notice(self, data, creating):
        title, details = str(data.get('title','')).strip(), str(data.get('details','')).strip()
        department, category = str(data.get('department','')).strip(), str(data.get('category','')).strip()
        expiry = str(data.get('expiryDate','') or '')
        if not title or len(title)>100: raise ValueError('Title must be between 1 and 100 characters.')
        if not details or len(details)>2000: raise ValueError('Details must be between 1 and 2,000 characters.')
        if not department or len(department)>100: raise ValueError('Choose a valid department.')
        if category not in {'Academic','Events','Examination','Scholarship','General'}: raise ValueError('Choose a valid category.')
        if expiry:
            try:
                date.fromisoformat(expiry)
                if expiry < date.today().isoformat(): raise ValueError('Expiry date cannot be in the past.')
            except ValueError: raise ValueError('Enter a valid expiry date.')
        prefix = (title, details, department, category)
        return (*prefix, date.today().isoformat(), expiry, int(bool(data.get('pinned')))) if creating else (*prefix, expiry, int(bool(data.get('pinned'))))

if __name__ == '__main__':
    initialize()
    port = int(os.environ.get('PORT', '8000'))
    host = os.environ.get('HOST', '127.0.0.1')
    print(f'Database: {DB_PATH}\nNotice board listening on {host}:{port}\nPress Ctrl+C to stop.')
    ThreadingHTTPServer((host, port), Handler).serve_forever()

