// Database layer.
//  - If DATABASE_URL is set (postgres://...)  -> cloud PostgreSQL (Neon, Supabase, Render, AWS RDS, etc.)
//  - Otherwise                                 -> local SQLite file  ($DATA_DIR/crm.db)
// Every query goes through the same async API: all / get / run / insert / tx
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

// ---- load .env file (so non-developers can just edit a text file) ----
(function loadEnv() {
  const f = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
})();

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const isPg = /^postgres(ql)?:\/\//i.test(DATABASE_URL);

// ---------------- adapters ----------------
// Convert "?" and "@name" placeholders to Postgres $1, $2 ...
function toPg(sql, params) {
  if (params == null) return { text: sql, values: [] };
  if (Array.isArray(params)) {
    let i = 0;
    return { text: sql.replace(/\?/g, () => '$' + ++i), values: params };
  }
  const names = [];
  const text = sql.replace(/@(\w+)/g, (_, n) => {
    let idx = names.indexOf(n);
    if (idx < 0) { names.push(n); idx = names.length - 1; }
    return '$' + (idx + 1);
  });
  return { text, values: names.map((n) => (params[n] === undefined ? null : params[n])) };
}

let pool = null, sqlite = null;

function pgApi(runner) {
  const q = async (sql, params) => { const { text, values } = toPg(sql, params); return runner.query(text, values); };
  return {
    all: async (sql, p) => (await q(sql, p)).rows,
    get: async (sql, p) => (await q(sql, p)).rows[0],
    run: async (sql, p) => ({ changes: (await q(sql, p)).rowCount }),
    insert: async (sql, p) => (await q(sql + ' RETURNING id', p)).rows[0].id,
    exec: async (sql) => runner.query(sql),
  };
}

function sqliteApi() {
  // named params: pass only the ones the SQL actually uses
  const norm = (p, sql) => {
    if (p == null) return [];
    if (Array.isArray(p)) return p;
    const used = new Set((sql.match(/@(\w+)/g) || []).map((x) => x.slice(1)));
    const o = {}; for (const k of used) o[k] = p[k] === undefined ? null : p[k];
    return [o];
  };
  return {
    all: async (sql, p) => sqlite.prepare(sql).all(...norm(p, sql)),
    get: async (sql, p) => sqlite.prepare(sql).get(...norm(p, sql)),
    run: async (sql, p) => ({ changes: sqlite.prepare(sql).run(...norm(p, sql)).changes }),
    insert: async (sql, p) => sqlite.prepare(sql).run(...norm(p, sql)).lastInsertRowid,
    exec: async (sql) => sqlite.exec(sql),
  };
}

const db = { isPg, kind: isPg ? 'PostgreSQL' : 'SQLite' };

async function connect() {
  if (isPg) {
    const { Pool, types } = require('pg');
    types.setTypeParser(20, (v) => parseInt(v, 10));   // COUNT / SUM bigint -> number
    types.setTypeParser(1700, (v) => parseFloat(v));    // numeric -> number
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL);
    const noSsl = local || /sslmode=disable/.test(DATABASE_URL) || process.env.PGSSL === 'disable';
    pool = new Pool({
      connectionString: DATABASE_URL.replace(/[?&]sslmode=[^&]*/g, ''),
      ssl: noSsl ? false : { rejectUnauthorized: false },
      max: Number(process.env.PG_POOL_SIZE || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });
    pool.on('error', (e) => console.error('PostgreSQL pool error:', e.message));
    Object.assign(db, pgApi(pool));
    db.tx = async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const r = await fn(pgApi(client));
        await client.query('COMMIT');
        return r;
      } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
      finally { client.release(); }
    };
    await pool.query('SELECT 1');
  } else {
    const Database = require('better-sqlite3');
    sqlite = new Database(path.join(DATA_DIR, 'crm.db'));
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');
    Object.assign(db, sqliteApi());
    db.tx = async (fn) => fn(db);
    db.backupFile = (file) => sqlite.backup(file);
  }
}

// ---------------- schema (same tables on both databases) ----------------
function schema() {
  const ID = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  const BLOB = isPg ? 'BYTEA' : 'BLOB';
  const NOW = isPg
    ? `(to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))`
    : `(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
  return `
CREATE TABLE IF NOT EXISTS users (
  id ${ID},
  name TEXT NOT NULL,
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'agent',
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  last_assigned_at TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users (LOWER(username));

CREATE TABLE IF NOT EXISTS leads (
  id ${ID},
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL,
  phone_key TEXT NOT NULL,
  alt_phone TEXT,
  email TEXT,
  city TEXT,
  source TEXT,
  product TEXT,
  budget TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  priority TEXT NOT NULL DEFAULT 'normal',
  assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  next_followup_at TEXT,
  followup_note TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  total_calls INTEGER NOT NULL DEFAULT 0,
  last_contacted_at TEXT,
  last_call_status TEXT,
  notes TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  updated_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_leads_phone_key ON leads(phone_key);
CREATE INDEX IF NOT EXISTS idx_leads_assigned ON leads(assigned_to);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
CREATE INDEX IF NOT EXISTS idx_leads_followup ON leads(next_followup_at);
CREATE INDEX IF NOT EXISTS idx_leads_created ON leads(created_at);

CREATE TABLE IF NOT EXISTS activities (
  id ${ID},
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  status TEXT,
  note TEXT,
  meta TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_act_lead ON activities(lead_id);
CREATE INDEX IF NOT EXISTS idx_act_created ON activities(created_at);

CREATE TABLE IF NOT EXISTS calls (
  id ${ID},
  lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  direction TEXT NOT NULL DEFAULT 'outbound',
  customer_number TEXT,
  agent_number TEXT,
  status TEXT,
  duration INTEGER DEFAULT 0,
  recording_url TEXT,
  provider_call_id TEXT,
  source TEXT NOT NULL DEFAULT 'crm',
  raw TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_calls_lead ON calls(lead_id);
CREATE INDEX IF NOT EXISTS idx_calls_provider ON calls(provider_call_id);
CREATE INDEX IF NOT EXISTS idx_calls_created ON calls(created_at);

CREATE TABLE IF NOT EXISTS followups (
  id ${ID},
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  due_at TEXT NOT NULL,
  note TEXT,
  auto INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  done_at TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_fu_due ON followups(done, due_at);
CREATE INDEX IF NOT EXISTS idx_fu_lead ON followups(lead_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_logs (
  id ${ID},
  method TEXT,
  body TEXT,
  result TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS products (
  id ${ID},
  category TEXT NOT NULL DEFAULT 'Windows',
  name TEXT NOT NULL,
  model TEXT,
  price REAL NOT NULL,
  mrp REAL,
  processor TEXT NOT NULL,
  ram TEXT NOT NULL,
  ssd TEXT NOT NULL,
  screen TEXT,
  graphics TEXT,
  condition_grade TEXT,
  warranty TEXT,
  stock INTEGER,
  description TEXT,
  video_links TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  updated_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);

CREATE TABLE IF NOT EXISTS media (
  id ${ID},
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'image',
  mime TEXT,
  name TEXT,
  size INTEGER DEFAULT 0,
  data ${BLOB},
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_token ON media(token);
CREATE INDEX IF NOT EXISTS idx_media_product ON media(product_id);

CREATE TABLE IF NOT EXISTS shares (
  id ${ID},
  token TEXT NOT NULL,
  lead_id INTEGER REFERENCES leads(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  product_ids TEXT NOT NULL,
  message TEXT,
  views INTEGER NOT NULL DEFAULT 0,
  last_viewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_shares_token ON shares(token);
CREATE INDEX IF NOT EXISTS idx_shares_lead ON shares(lead_id);

CREATE TABLE IF NOT EXISTS sales (
  id ${ID},
  lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_name TEXT,
  category TEXT,
  quantity INTEGER NOT NULL DEFAULT 1,
  amount REAL NOT NULL,
  payment_mode TEXT,
  payment_status TEXT NOT NULL DEFAULT 'paid',
  invoice_no TEXT,
  serial_no TEXT,
  notes TEXT,
  sold_at TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_sales_sold ON sales(sold_at);
CREATE INDEX IF NOT EXISTS idx_sales_user ON sales(user_id);
CREATE INDEX IF NOT EXISTS idx_sales_lead ON sales(lead_id);

CREATE TABLE IF NOT EXISTS attendance (
  id ${ID},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  reason TEXT,
  remark TEXT,
  at TEXT NOT NULL DEFAULT ${NOW},
  ip TEXT,
  device TEXT
);
CREATE INDEX IF NOT EXISTS idx_att_user_at ON attendance(user_id, at);
CREATE INDEX IF NOT EXISTS idx_att_at ON attendance(at);`;
}

// Columns added after the first release. Added automatically to existing databases (old data is kept).
const NEW_COLUMNS = {
  leads: [
    ['company', 'TEXT'], ['state', 'TEXT'], ['campaign', 'TEXT'],
    ['premium', 'INTEGER NOT NULL DEFAULT 0'], ['premium_at', 'TEXT'], ['getgabs_status', 'TEXT'],
    ['status_changed_at', 'TEXT'], ['owner_since', 'TEXT'],
  ],
  users: [['last_login_at', 'TEXT'], ['presence', "TEXT NOT NULL DEFAULT 'offline'"], ['presence_reason', 'TEXT'], ['presence_since', 'TEXT'], ['last_seen_at', 'TEXT']],
  webhook_logs: [['source', "TEXT NOT NULL DEFAULT 'kommuno'"]],
};
async function migrate() {
  for (const [table, cols] of Object.entries(NEW_COLUMNS)) {
    const have = isPg
      ? (await db.all('SELECT column_name AS name FROM information_schema.columns WHERE table_name = ?', [table])).map((r) => r.name)
      : (await db.all(`PRAGMA table_info(${table})`)).map((r) => r.name);
    for (const [col, type] of cols) {
      if (!have.includes(col)) await db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
    }
  }
  const extra = [
    'CREATE INDEX IF NOT EXISTS idx_leads_premium ON leads(premium)',
    'CREATE INDEX IF NOT EXISTS idx_leads_updated ON leads(updated_at)',
    'CREATE INDEX IF NOT EXISTS idx_leads_state ON leads(state)',
    'CREATE INDEX IF NOT EXISTS idx_calls_customer ON calls(customer_number)',
  ];
  for (const sql of extra) await db.exec(sql);
  // old rows: status age starts at last update
  await db.run('UPDATE leads SET status_changed_at = updated_at WHERE status_changed_at IS NULL');
  await db.run('UPDATE leads SET owner_since = created_at WHERE owner_since IS NULL AND assigned_to IS NOT NULL');
}

// ---------------- default settings ----------------
const DEFAULT_STATUSES = [
  // group: open = in progress | won = converted | closed = lost | invalid = not a real lead
  // slaDays: lead must move out of this status within N days (Disposition dashboard shows overdue)
  { key: 'new', label: 'New', color: '#2563eb', group: 'open', slaDays: 1 },
  { key: 'contacted', label: 'Contacted', color: '#0891b2', group: 'open', nextDayAt: '11:00', resetsAttempts: true, slaDays: 2 },
  { key: 'interested', label: 'Interested', color: '#16a34a', group: 'open', nextDayAt: '11:00', resetsAttempts: true, slaDays: 2 },
  { key: 'follow_up', label: 'Follow up', color: '#7c3aed', group: 'open', requireDate: true, resetsAttempts: true, slaDays: 2 },
  { key: 'callback', label: 'Call back later', color: '#9333ea', group: 'open', requireDate: true, resetsAttempts: true, slaDays: 2 },
  { key: 'quotation_sent', label: 'Price / photos shared', color: '#0ea5e9', group: 'open', nextDayAt: '12:00', resetsAttempts: true, slaDays: 1 },
  { key: 'visit_scheduled', label: 'Store visit scheduled', color: '#0d9488', group: 'open', requireDate: true, resetsAttempts: true, slaDays: 3 },
  { key: 'ringing', label: 'Ringing / No answer', color: '#f59e0b', group: 'open', retryMinutes: 120, unanswered: true, slaDays: 1 },
  { key: 'busy', label: 'Busy', color: '#ea580c', group: 'open', retryMinutes: 60, unanswered: true, slaDays: 1 },
  { key: 'switch_off', label: 'Switched off', color: '#dc2626', group: 'open', retryMinutes: 240, unanswered: true, slaDays: 1 },
  { key: 'not_reachable', label: 'Not reachable', color: '#b91c1c', group: 'open', retryMinutes: 240, unanswered: true, slaDays: 1 },
  { key: 'converted', label: 'Converted / Sold', color: '#15803d', group: 'won' },
  { key: 'not_interested', label: 'Not interested', color: '#6b7280', group: 'closed' },
  { key: 'price_issue', label: 'Pricing issue', color: '#78716c', group: 'closed' },
  { key: 'bought_elsewhere', label: 'Bought elsewhere', color: '#57534e', group: 'closed' },
  { key: 'lost', label: 'Lost / Unreachable', color: '#374151', group: 'closed' },
  { key: 'not_relevant', label: 'Not a relevant enquiry', color: '#9ca3af', group: 'invalid' },
  { key: 'job_related', label: 'Job related', color: '#a1a1aa', group: 'invalid' },
  { key: 'wrong_number', label: 'Wrong / invalid number', color: '#4b5563', group: 'invalid' },
];

const DEFAULTS = {
  company: { name: 'Renewfy', timezoneOffsetMinutes: 330 },
  statuses: DEFAULT_STATUSES,
  rules: {
    workStart: '10:00', workEnd: '19:00', workDays: [1, 2, 3, 4, 5, 6],
    maxAttempts: 6, maxAttemptsStatus: 'lost', autoAssign: true,
    reminderLeadMinutes: 5, inboundMissedCreatesFollowup: true,
  },
  sources: ['Website', 'Google Ads', 'Meta Ads', 'WhatsApp', 'IVR Inbound', 'Walk-in', 'Referral', 'Institute', 'Other'],
  products: ['Laptop', 'MacBook', 'Desktop', 'Accessories', 'Repair / Service', 'Bulk / Corporate'],
  targets: { monthlySales: 1000000, monthlyConversions: 100 },
  breakReasons: ['Meeting', 'Tea / Coffee', 'Washroom', 'Lunch', 'Follow-up work', 'Training', 'Other'],
  paymentModes: ['Cash', 'UPI', 'Card', 'Bank transfer', 'EMI', 'Cheque'],
  productCategories: ['Windows', 'MacBook'],
  getgabs: {
    enabled: false, method: 'POST', url: '',
    headers: '{\n  "Content-Type": "application/json",\n  "Authorization": "Bearer {{api_key}}"\n}',
    body: '{\n  "phone": "{{phone_full}}",\n  "name": "{{name}}",\n  "tags": ["Premium Lead"],\n  "attributes": {\n    "crm_lead_id": "{{lead_id}}",\n    "owner": "{{owner}}",\n    "product": "{{product}}",\n    "city": "{{city}}"\n  }\n}',
    apiKey: '', successContains: '', countryCode: '91',
    inboundPremium: true, fieldMap: '{}',
    webhookToken: Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2),
  },
  kommuno: {
    enabled: false, method: 'POST', url: '',
    headers: '{\n  "Content-Type": "application/json"\n}',
    body: '{\n  "agent_number": "{{agent}}",\n  "customer_number": "{{customer}}",\n  "did": "{{did}}",\n  "ref_id": "{{lead_id}}"\n}',
    apiKey: '', did: '', successContains: '',
    webhookToken: Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2),
    fieldMap: '{}', countryCode: '91',
  },
};

// Settings are cached in memory (read once at start, updated on save)
const cache = {};
function setting(key) {
  const def = DEFAULTS[key];
  const val = cache[key] !== undefined ? cache[key] : def;
  if (def && !Array.isArray(def) && typeof def === 'object') return structuredClone({ ...def, ...val });
  return structuredClone(val);
}
async function saveSetting(key, value) {
  await db.run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
  cache[key] = value;
}

function phoneKey(p) { return String(p || '').replace(/\D/g, '').slice(-10); }

async function init() {
  await connect();
  for (const stmt of schema().split(';').map((s) => s.trim()).filter(Boolean)) await db.exec(stmt);
  await migrate();
  for (const row of await db.all('SELECT key, value FROM settings')) {
    try { cache[row.key] = JSON.parse(row.value); } catch {}
  }
  for (const key of Object.keys(DEFAULTS)) if (cache[key] === undefined) await saveSetting(key, DEFAULTS[key]);
  const c = await db.get('SELECT COUNT(*) AS c FROM users');
  if (!c.c) {
    await db.run('INSERT INTO users(name, username, password_hash, role, must_change_password) VALUES(?,?,?,?,1)',
      ['Admin', 'admin', bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'admin123', 10), 'admin']);
    console.log('Created default admin user: admin / ' + (process.env.ADMIN_PASSWORD ? '(ADMIN_PASSWORD)' : 'admin123'));
  }
  const where = isPg ? DATABASE_URL.replace(/\/\/([^:]+):[^@]+@/, '//$1:****@') : path.join(DATA_DIR, 'crm.db');
  console.log(`Database: ${db.kind} -> ${where}`);
}

const TABLES = ['users', 'settings', 'leads', 'activities', 'calls', 'followups', 'webhook_logs', 'products', 'media', 'shares', 'sales', 'attendance'];

module.exports = { db, init, setting, saveSetting, phoneKey, DEFAULTS, DATA_DIR, TABLES, isPg };
