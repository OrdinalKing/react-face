'use strict';

/**
 * Creates the database and tables. Safe to run repeatedly.
 *   npm run migrate
 */

const config = require('./config');
const { serverConnection, describeDbError } = require('./db');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
     username     VARCHAR(64)  NOT NULL,
     display_name VARCHAR(128) NULL,
     status       ENUM('active','locked') NOT NULL DEFAULT 'active',
     created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
     UNIQUE KEY uq_users_username (username)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  // One row per enrolled sample. Several templates per user lets someone enrol
  // again under different lighting without discarding the original.
  `CREATE TABLE IF NOT EXISTS face_templates (
     id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
     user_id      BIGINT UNSIGNED NOT NULL,
     descriptor   VARBINARY(512) NOT NULL,
     sample_count SMALLINT UNSIGNED NOT NULL DEFAULT 1,
     created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     KEY idx_templates_user (user_id),
     CONSTRAINT fk_templates_user FOREIGN KEY (user_id)
       REFERENCES users (id) ON DELETE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  // Single-use nonce, so a captured login request cannot simply be replayed.
  `CREATE TABLE IF NOT EXISTS login_challenges (
     id         CHAR(36) NOT NULL PRIMARY KEY,
     username   VARCHAR(64) NOT NULL,
     used       TINYINT(1) NOT NULL DEFAULT 0,
     expires_at DATETIME NOT NULL,
     created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     KEY idx_challenges_expires (expires_at)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  // Audit trail. Recording the distance makes threshold tuning evidence-based.
  `CREATE TABLE IF NOT EXISTS auth_events (
     id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
     user_id    BIGINT UNSIGNED NULL,
     username   VARCHAR(64) NOT NULL,
     event      ENUM('register','login_success','login_failed',
                     'template_added','template_removed','template_rejected') NOT NULL,
     distance   DECIMAL(6,4) NULL,
     reason     VARCHAR(64) NULL,
     ip         VARCHAR(45) NULL,
     user_agent VARCHAR(255) NULL,
     created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     KEY idx_events_user (user_id),
     KEY idx_events_created (created_at),
     CONSTRAINT fk_events_user FOREIGN KEY (user_id)
       REFERENCES users (id) ON DELETE SET NULL
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
];

async function migrate() {
  const connection = await serverConnection();

  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${config.db.database}\`
       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  console.log(`database "${config.db.database}" ready`);

  await connection.changeUser({ database: config.db.database });

  for (const statement of SCHEMA) {
    await connection.query(statement);
    const name = statement.match(/CREATE TABLE IF NOT EXISTS (\w+)/)[1];
    console.log(`  table ${name} ready`);
  }

  // Widen the event enum on databases created before template management
  // existed. Harmless to re-run on a fresh database.
  await connection.query(
    `ALTER TABLE auth_events MODIFY COLUMN event
       ENUM('register','login_success','login_failed',
            'template_added','template_removed','template_rejected') NOT NULL`
  );
  console.log('  auth_events.event enum up to date');

  const [tables] = await connection.query('SHOW TABLES');
  console.log(`\n${tables.length} tables in ${config.db.database}`);
  await connection.end();
}

migrate().then(
  () => process.exit(0),
  (error) => {
    console.error('\nMigration failed:', describeDbError(error));
    process.exit(1);
  }
);
