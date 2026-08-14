'use strict';

const mysql = require('mysql2/promise');
const config = require('./config');

let pool = null;

/** Lazily created shared connection pool. */
function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      // descriptors are VARBINARY; keep them as Buffers rather than strings
      charset: 'utf8mb4_unicode_ci'
    });
  }
  return pool;
}

function query(sql, params) {
  return getPool()
    .execute(sql, params === undefined ? [] : params)
    .then((result) => result[0]);
}

/** Connects without selecting a database — used by the migration to CREATE it. */
function serverConnection() {
  return mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    multipleStatements: true
  });
}

function close() {
  if (!pool) return Promise.resolve();
  const current = pool;
  pool = null;
  return current.end();
}

/** Turns driver-level failures into messages that say what to actually do. */
function describeDbError(error) {
  switch (error.code) {
    case 'ER_ACCESS_DENIED_ERROR':
      return 'MySQL rejected the credentials in server/.env (DB_USER / DB_PASSWORD).';
    case 'ECONNREFUSED':
      return `Nothing is listening on ${config.db.host}:${config.db.port}. Is MySQL running?`;
    case 'ER_BAD_DB_ERROR':
      return `Database "${config.db.database}" does not exist. Run: npm run migrate`;
    case 'ER_NOT_SUPPORTED_AUTH_MODE':
      return (
        'MySQL 8 is using caching_sha2_password in a mode this client cannot negotiate. ' +
        "Create a dedicated user with: ALTER USER 'face_auth'@'localhost' " +
        "IDENTIFIED WITH mysql_native_password BY '<password>';"
      );
    default:
      return error.message;
  }
}

module.exports = { getPool, query, serverConnection, close, describeDbError };
