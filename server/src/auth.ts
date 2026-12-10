import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Clock } from './clock.js';
import type { Db } from './db/types.js';

export interface Player {
  id: string;
  username: string;
  displayName: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    player?: Player;
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createSession(db: Db, clock: Clock, playerId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.transaction((tx) =>
    tx.all(
      'INSERT INTO sessions (token_hash, player_id, created_at) VALUES (?, ?, ?) RETURNING token_hash',
      [hashToken(token), playerId, clock.now()],
    ),
  );
  return token;
}

/** Returns a session token and the player, or null for bad credentials. */
export async function login(
  db: Db,
  clock: Clock,
  username: string,
  password: string,
): Promise<{ token: string; player: Player } | null> {
  const [row] = await db.transaction((tx) =>
    tx.all<{ id: string; username: string; display_name: string; password_hash: string }>(
      `SELECT p.id, p.username, p.display_name, c.password_hash
       FROM players p JOIN credentials c ON c.player_id = p.id
       WHERE p.username = ?`,
      [username],
    ),
  );
  if (!row || !verifyPassword(password, row.password_hash)) return null;
  const token = await createSession(db, clock, row.id);
  return { token, player: { id: row.id, username: row.username, displayName: row.display_name } };
}

export async function logout(db: Db, token: string): Promise<void> {
  await db.transaction((tx) =>
    tx.all('DELETE FROM sessions WHERE token_hash = ? RETURNING token_hash', [hashToken(token)]),
  );
}

export function bearerToken(req: Request): string | null {
  const header = req.get('authorization') ?? '';
  const match = /^Bearer (.+)$/.exec(header);
  return match ? match[1] : null;
}

/** Express middleware: resolves the bearer token to `req.player` or responds 401. */
export function requirePlayer(db: Db) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = bearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'UNAUTHENTICATED', message: 'Log in first' });
      return;
    }
    const [row] = await db.transaction((tx) =>
      tx.all<{ id: string; username: string; display_name: string }>(
        `SELECT p.id, p.username, p.display_name
         FROM sessions s JOIN players p ON p.id = s.player_id
         WHERE s.token_hash = ?`,
        [hashToken(token)],
      ),
    );
    if (!row) {
      res.status(401).json({ error: 'UNAUTHENTICATED', message: 'Session expired, log in again' });
      return;
    }
    req.player = { id: row.id, username: row.username, displayName: row.display_name };
    next();
  };
}
