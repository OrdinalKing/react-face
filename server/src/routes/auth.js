'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');

const config = require('../config');
const { query } = require('../db');
const face = require('../lib/face');
const { issueToken, uuid } = require('../lib/tokens');
const authenticate = require('../middleware/authenticate');

const router = express.Router();

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,64}$/;
const CHALLENGE_TTL_MS = 2 * 60 * 1000;

/**
 * Face verification is a brute-forceable check, so the login endpoints are
 * rate limited far more tightly than a password form would be.
 */
const loginLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 20,
  message: { error: 'Too many attempts. Try again in a few minutes.' }
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { error: 'Too many registrations from this address.' }
});

function clientIp(req) {
  return (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 45);
}

function userAgent(req) {
  return String(req.headers['user-agent'] || '').slice(0, 255);
}

function recordEvent(req, event, details) {
  const data = details || {};
  return query(
    `INSERT INTO auth_events (user_id, username, event, distance, reason, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      data.userId === undefined ? null : data.userId,
      data.username || '',
      event,
      data.distance === undefined || !Number.isFinite(data.distance)
        ? null
        : Number(data.distance.toFixed(4)),
      data.reason || null,
      clientIp(req),
      userAgent(req)
    ]
  ).catch((error) => {
    // auditing must never break the request it is auditing
    console.error('[audit] could not record event:', error.message);
  });
}

function validUsername(value) {
  return typeof value === 'string' && USERNAME_PATTERN.test(value.trim());
}

/**
 * How far the individual samples sit from their own average. A large spread
 * means the capture did not hold one steady face -- someone walked through
 * frame, or the subject moved out and back.
 */
function sampleSpread(samples, centre) {
  return Math.max.apply(
    null,
    samples.map((sample) => face.euclideanDistance(sample, centre))
  );
}

/* ------------------------------------------------------------------ register */

router.post('/register', registerLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const username = validUsername(body.username) ? body.username.trim() : null;

    if (!username) {
      return res.status(400).json({
        error: 'Username must be 3-64 characters, letters, digits, dot, dash or underscore.'
      });
    }

    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 128)
        : null;

    // throws InvalidDescriptorError (400) on anything malformed
    const samples = face.parseDescriptorList(body.descriptors, 3, 20);

    const existing = await query('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
    if (existing.length) {
      return res.status(409).json({ error: 'That username is already registered.' });
    }

    // Reject enrolments whose own samples disagree — that means the capture
    // caught more than one person, or the face moved out of frame mid-capture.
    const centre = face.averageDescriptors(samples);
    const spread = sampleSpread(samples, centre);
    if (spread > config.face.matchThreshold) {
      return res.status(400).json({
        error:
          'The captured samples do not look like the same person. Hold still, keep one face in frame, and try again.',
        spread: Number(spread.toFixed(4))
      });
    }

    const insert = await query(
      'INSERT INTO users (username, display_name) VALUES (?, ?)',
      [username, displayName]
    );
    const userId = insert.insertId;

    await query(
      'INSERT INTO face_templates (user_id, descriptor, sample_count) VALUES (?, ?, ?)',
      [userId, face.descriptorToBuffer(centre), samples.length]
    );

    await recordEvent(req, 'register', { userId, username });

    return res.status(201).json({
      user: { id: userId, username, displayName },
      samples: samples.length,
      spread: Number(spread.toFixed(4))
    });
  } catch (error) {
    return next(error);
  }
});

/* ----------------------------------------------------------------- challenge */

/**
 * Issues a single-use nonce that must accompany the login descriptor.
 *
 * A challenge is returned even for unknown usernames: replying "no such user"
 * here would let anyone enumerate who is registered.
 */
router.post('/challenge', loginLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!validUsername(body.username)) {
      return res.status(400).json({ error: 'Invalid username.' });
    }
    const username = body.username.trim();

    const id = uuid();
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);

    await query(
      'INSERT INTO login_challenges (id, username, expires_at) VALUES (?, ?, ?)',
      [id, username, expiresAt]
    );

    // opportunistic cleanup of expired rows
    query('DELETE FROM login_challenges WHERE expires_at < NOW()').catch(() => {});

    return res.json({ challengeId: id, expiresAt: expiresAt.toISOString() });
  } catch (error) {
    return next(error);
  }
});

/* --------------------------------------------------------------------- login */

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!validUsername(body.username)) {
      return res.status(400).json({ error: 'Invalid username.' });
    }
    const username = body.username.trim();
    const descriptor = face.parseDescriptor(body.descriptor);

    if (typeof body.challengeId !== 'string' || !body.challengeId) {
      return res.status(400).json({ error: 'Missing challenge. Request one first.' });
    }

    // Claim the challenge atomically so a captured request cannot be replayed:
    // the UPDATE only affects a row that is still unused and unexpired.
    const claimed = await query(
      `UPDATE login_challenges SET used = 1
        WHERE id = ? AND username = ? AND used = 0 AND expires_at > NOW()`,
      [body.challengeId, username]
    );
    if (!claimed.affectedRows) {
      await recordEvent(req, 'login_failed', { username, reason: 'bad_challenge' });
      return res.status(400).json({ error: 'Challenge is invalid, expired, or already used.' });
    }

    const users = await query(
      'SELECT id, username, display_name, status FROM users WHERE username = ? LIMIT 1',
      [username]
    );

    // Same generic response whether the user is missing or the face is wrong,
    // so failures do not reveal which usernames exist.
    const reject = (reason, distance) => {
      recordEvent(req, 'login_failed', {
        userId: users.length ? users[0].id : undefined,
        username,
        reason,
        distance
      });
      return res.status(401).json({ error: 'Face did not match. Please try again.' });
    };

    if (!users.length) return reject('no_such_user');

    const user = users[0];
    if (user.status === 'locked') {
      await recordEvent(req, 'login_failed', { userId: user.id, username, reason: 'locked' });
      return res.status(403).json({ error: 'This account is locked.' });
    }

    const templates = await query(
      'SELECT id, descriptor FROM face_templates WHERE user_id = ?',
      [user.id]
    );
    if (!templates.length) return reject('no_template');

    // 1:1 verification -- only this user's templates are ever considered, so
    // accuracy does not degrade as the user table grows.
    const match = face.bestMatch(templates, descriptor);

    if (match.distance > config.face.matchThreshold) {
      return reject('distance_exceeded', match.distance);
    }

    await recordEvent(req, 'login_success', {
      userId: user.id,
      username,
      distance: match.distance
    });

    return res.json({
      token: issueToken(user),
      user: { id: user.id, username: user.username, displayName: user.display_name },
      match: {
        distance: Number(match.distance.toFixed(4)),
        threshold: config.face.matchThreshold
      }
    });
  } catch (error) {
    return next(error);
  }
});

/* ----------------------------------------------------------------- protected */

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT u.id, u.username, u.display_name, u.created_at,
              (SELECT COUNT(*) FROM face_templates t WHERE t.user_id = u.id) AS templates
         FROM users u WHERE u.id = ? LIMIT 1`,
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User no longer exists.' });

    const row = rows[0];
    return res.json({
      user: {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        createdAt: row.created_at,
        templates: Number(row.templates)
      }
    });
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------ face template admin */

router.get('/templates', authenticate, async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT id, sample_count, created_at FROM face_templates
        WHERE user_id = ? ORDER BY created_at ASC`,
      [req.user.id]
    );
    return res.json({ templates: rows });
  } catch (error) {
    return next(error);
  }
});

/**
 * Enrols an ADDITIONAL face template for the signed-in user — useful for
 * adding glasses, a beard, or a second lighting condition without discarding
 * the original.
 *
 * The new face must itself match an existing template. A valid session alone
 * is deliberately not enough: otherwise anyone who stole a token could enrol
 * their own face and gain permanent, first-class access to the account.
 */
router.post('/templates', authenticate, async (req, res, next) => {
  try {
    const body = req.body || {};
    const samples = face.parseDescriptorList(body.descriptors, 3, 20);
    const centre = face.averageDescriptors(samples);

    const spread = sampleSpread(samples, centre);
    if (spread > config.face.matchThreshold) {
      return res.status(400).json({
        error:
          'The captured samples do not look like the same person. Hold still, keep one face in frame, and try again.',
        spread: Number(spread.toFixed(4))
      });
    }

    const existing = await query(
      'SELECT id, descriptor FROM face_templates WHERE user_id = ?',
      [req.user.id]
    );

    let distance = null;
    if (existing.length) {
      const match = face.bestMatch(existing, centre);
      distance = Number(match.distance.toFixed(4));

      if (match.distance > config.face.matchThreshold) {
        await recordEvent(req, 'template_rejected', {
          userId: req.user.id,
          username: req.user.username,
          distance: match.distance,
          reason: 'face_mismatch'
        });
        return res.status(403).json({
          error:
            'This face does not match the one already registered to this account, so it cannot be added.',
          distance
        });
      }
    }

    const insert = await query(
      'INSERT INTO face_templates (user_id, descriptor, sample_count) VALUES (?, ?, ?)',
      [req.user.id, face.descriptorToBuffer(centre), samples.length]
    );

    await recordEvent(req, 'template_added', {
      userId: req.user.id,
      username: req.user.username,
      distance: distance === null ? undefined : distance
    });

    return res.status(201).json({
      template: { id: insert.insertId, sampleCount: samples.length },
      distance,
      spread: Number(spread.toFixed(4)),
      total: existing.length + 1
    });
  } catch (error) {
    return next(error);
  }
});

router.delete('/templates/:id', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid template id.' });
    }

    const rows = await query('SELECT id FROM face_templates WHERE user_id = ?', [req.user.id]);

    // Removing the last template would lock the account out permanently,
    // since there would be nothing left to verify a login against.
    if (rows.length <= 1) {
      return res.status(409).json({
        error: 'You must keep at least one face template, otherwise you could not sign in again.'
      });
    }

    const removed = await query('DELETE FROM face_templates WHERE id = ? AND user_id = ?', [
      id,
      req.user.id
    ]);
    if (!removed.affectedRows) {
      return res.status(404).json({ error: 'No such template on this account.' });
    }

    await recordEvent(req, 'template_removed', {
      userId: req.user.id,
      username: req.user.username
    });

    return res.json({ removed: id, remaining: rows.length - 1 });
  } catch (error) {
    return next(error);
  }
});

router.get('/events', authenticate, async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT event, distance, reason, ip, created_at
         FROM auth_events WHERE user_id = ?
        ORDER BY created_at DESC LIMIT 20`,
      [req.user.id]
    );
    return res.json({ events: rows });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
