'use strict';

const { verifyToken } = require('../lib/tokens');

/** Rejects the request unless it carries a valid `Authorization: Bearer <jwt>`. */
function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer (.+)$/);

  if (!match) {
    return res.status(401).json({ error: 'Missing bearer token' });
  }

  try {
    const payload = verifyToken(match[1]);
    req.user = { id: Number(payload.sub), username: payload.username };
    return next();
  } catch (error) {
    const expired = error.name === 'TokenExpiredError';
    return res.status(401).json({ error: expired ? 'Session expired' : 'Invalid token' });
  }
}

module.exports = authenticate;
