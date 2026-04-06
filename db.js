const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, '../hospital.db');

let db = null;

// Save DB to disk
const persist = () => {
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
};

// Auto-save every 5 seconds
setInterval(persist, 5000);

const initDB = async () => {
  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  // Create tables
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS doctors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      specialization TEXT DEFAULT 'General',
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      dob TEXT,
      blood_group TEXT,
      address TEXT,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      appointment_date TEXT NOT NULL,
      appointment_time TEXT NOT NULL,
      reason TEXT,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      report_name TEXT NOT NULL,
      s3_key TEXT NOT NULL,
      uploaded_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS billing (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Seed default admin (password: Admin@123)
  const existing = db.exec("SELECT id FROM users WHERE email='admin@hospital.com'");
  if (!existing.length || !existing[0].values.length) {
    const hashed = bcrypt.hashSync('Admin@123', 10);
    db.run('INSERT INTO users (name, email, password, role) VALUES (?,?,?,?)',
      ['Admin', 'admin@hospital.com', hashed, 'admin']);
    persist();
  }

  console.log('✅ SQLite database ready');
};

// Convert sql.js result to array of row objects
const toRows = (result) => {
  if (!result || !result.length) return [];
  const { columns, values } = result[0];
  return values.map(row =>
    Object.fromEntries(columns.map((col, i) => [col, row[i]]))
  );
};

// Promise-compatible query interface (matches mysql2 pool.query style)
const query = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    try {
      const upper = sql.trim().toUpperCase();
      if (upper.startsWith('SELECT')) {
        const result = db.exec(sql, params);
        resolve([toRows(result)]);
      } else {
        db.run(sql, params);
        const insertId = db.exec('SELECT last_insert_rowid() as id')[0]?.values[0][0];
        resolve([{ insertId, affectedRows: 1 }]);
      }
    } catch (err) {
      reject(err);
    }
  });
};

module.exports = { query, initDB };
