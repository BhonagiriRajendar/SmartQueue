/**
 * SmartQueue Hospital Queue Management System
 * Password Reset / Hash Sync Utility Script
 *
 * Hashes default staff passwords using bcrypt and updates the `users` table
 * in the MySQL database.
 *
 * Usage:
 *   node backend/scripts/resetPasswords.js
 *   or from backend folder:
 *   npm run seed:hash
 */

const path = require('path');
const dotenv = require('dotenv');

// Load environment variables from backend/.env or root .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

let bcrypt;
try {
  bcrypt = require('bcrypt');
} catch {
  try {
    bcrypt = require('bcryptjs');
  } catch (err) {
    console.error('Error: Neither bcrypt nor bcryptjs is installed. Run `npm install bcrypt` in backend/');
    process.exit(1);
  }
}

const mysql = require('mysql2/promise');

const BCRYPT_ROUNDS = 10;

const USERS_TO_UPDATE = [
  {
    email: 'admin@smartqueue.com',
    password: 'Admin@123',
    role: 'admin',
    description: 'System Administrator'
  },
  {
    email: 'reception@smartqueue.com',
    password: 'Reception@123',
    role: 'receptionist',
    description: 'Receptionist'
  },
  {
    email: 'dr.sharma@smartqueue.com',
    password: 'Doctor@123',
    role: 'doctor',
    description: 'Dr. Ramesh Sharma (General Medicine)'
  },
  {
    email: 'dr.patel@smartqueue.com',
    password: 'Doctor@123',
    role: 'doctor',
    description: 'Dr. Ananya Patel (Cardiology)'
  },
  {
    email: 'dr.rao@smartqueue.com',
    password: 'Doctor@123',
    role: 'doctor',
    description: 'Dr. Suresh Rao (Pediatrics)'
  }
];

async function resetPasswords() {
  const dbConfig = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : '',
    database: process.env.DB_NAME || 'smartqueue'
  };

  console.log('='.repeat(65));
  console.log(' SmartQueue - Password Reset / Hash Sync Script');
  console.log('='.repeat(65));
  console.log(`Connecting to MySQL database "${dbConfig.database}" at ${dbConfig.host}:${dbConfig.port}...`);

  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    console.log('Connected to MySQL successfully.\n');
  } catch (connErr) {
    console.error('Database connection failed:', connErr.message);
    console.error('Please verify MySQL is running and your DB credentials are correct.');
    process.exit(1);
  }

  try {
    console.log('Generating bcrypt hashes and updating users table...\n');

    for (const user of USERS_TO_UPDATE) {
      const hash = await bcrypt.hash(user.password, BCRYPT_ROUNDS);

      // Verify that the hash compares true against the plain password
      const verified = await bcrypt.compare(user.password, hash);
      if (!verified) {
        throw new Error(`Self-check failed: Hash generation mismatch for ${user.email}`);
      }

      const [result] = await connection.execute(
        'UPDATE users SET password_hash = ?, updated_at = NOW() WHERE email = ?',
        [hash, user.email]
      );

      if (result.affectedRows > 0) {
        console.log(` [UPDATED] ${user.email} (${user.role})`);
        console.log(`           Password: "${user.password}"`);
        console.log(`           Hash:     ${hash}`);
      } else {
        console.log(` [SKIPPED] ${user.email} - User not found in database.`);
        console.log(`           Make sure database/seed.sql has been executed first.`);
      }
    }

    console.log('\n' + '='.repeat(65));
    console.log(' Password reset completed successfully.');
    console.log('='.repeat(65));
  } catch (error) {
    console.error('Error while resetting passwords:', error);
    process.exitCode = 1;
  } finally {
    if (connection) {
      await connection.end();
      console.log('Database connection closed.');
    }
  }
}

if (require.main === module) {
  resetPasswords();
}

module.exports = { resetPasswords, USERS_TO_UPDATE };
