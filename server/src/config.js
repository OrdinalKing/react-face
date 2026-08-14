'use strict';

const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function required(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    throw new Error(
      `Missing ${name} in server/.env — copy server/.env.example to server/.env and fill it in.`
    );
  }
  return String(value).trim();
}

function optional(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : String(value).trim();
}

function number(name, fallback) {
  const value = optional(name, null);
  if (value === null) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${name} must be a number, got "${value}"`);
  return parsed;
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters. Generate one with: npm run secret');
}

const config = {
  db: {
    host: optional('DB_HOST', 'localhost'),
    port: number('DB_PORT', 3306),
    user: required('DB_USER'),
    // an empty password is unusual but legal, so this one is not `required`
    password: optional('DB_PASSWORD', ''),
    database: optional('DB_NAME', 'face_auth')
  },
  jwt: {
    secret: jwtSecret,
    expiresIn: optional('JWT_EXPIRES_IN', '1h')
  },
  port: number('PORT', 4000),
  corsOrigin: optional('CORS_ORIGIN', 'http://localhost:3000'),
  face: {
    matchThreshold: number('FACE_MATCH_THRESHOLD', 0.45),
    registerSamples: number('REGISTER_SAMPLES', 5)
  }
};

if (config.face.matchThreshold <= 0 || config.face.matchThreshold >= 1) {
  throw new Error('FACE_MATCH_THRESHOLD must be between 0 and 1 (0.45 is a sensible default)');
}

module.exports = config;
