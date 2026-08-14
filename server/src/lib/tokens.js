'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');

function issueToken(user) {
  return jwt.sign(
    { sub: String(user.id), username: user.username },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn, issuer: 'face-auth' }
  );
}

function verifyToken(token) {
  return jwt.verify(token, config.jwt.secret, { issuer: 'face-auth' });
}

/**
 * Node 12 has no crypto.randomUUID (added in 14.17), so build a v4 UUID from
 * random bytes with the version and variant bits set.
 */
function uuid() {
  const bytes = crypto.randomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20)
  ].join('-');
}

module.exports = { issueToken, verifyToken, uuid };
