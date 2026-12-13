import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

const { Pool } = pg;

const host = process.env.SQL_HOST || '127.0.0.1';
const useSsl =
  process.env.SQL_SSL === 'true' ||
  (process.env.SQL_SSL !== 'false' &&
    host !== '127.0.0.1' &&
    host !== 'localhost' &&
    !host.startsWith('/cloudsql/'));

// TLS: an explicit CA pins and verifies the server certificate. Without one we
// keep the Supabase pooler compatible default (encrypted, unverified) unless the
// deployment opts into strict verification via SQL_SSL_REJECT_UNAUTHORIZED.
const sslCa = (process.env.SQL_SSL_CA || '').trim().replace(/\\n/g, '\n');
const sslConfig = !useSsl
  ? false
  : sslCa
  ? { ca: sslCa, rejectUnauthorized: true }
  : { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED === 'true' };

// Mandatory Object Method for Cloud SQL / PostgreSQL (lazy pool, zero startup probe)
const pool = new Pool({
  host,
  port: Number(process.env.SQL_PORT) || 5432,
  user: process.env.SQL_USER || 'postgres',
  password: process.env.SQL_PASSWORD || '',
  database: process.env.SQL_DB_NAME || 'postgres',
  ssl: sslConfig,
  max: Number(process.env.SQL_POOL_MAX) || 4,
  idleTimeoutMillis: 15000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('[PostgreSQL Pool Error]', err.message);
});

export const db = drizzle(pool, { schema });
export { pool };

export interface SchemaCapabilities {
  hasGroupIdColumn: boolean;
  hasProjectReportColumn: boolean;
  hasCommunityCreditTable: boolean;
  hasCommunityRecordingsTable: boolean;
}

let capabilitiesPromise: Promise<SchemaCapabilities> | null = null;

export function getSchemaCapabilities(): Promise<SchemaCapabilities> {
  if (!capabilitiesPromise) {
    capabilitiesPromise = (async () => {
      try {
        const res = await pool.query<{ table_name: string; column_name: string }>(
          `SELECT table_name, column_name
           FROM information_schema.columns
           WHERE table_schema = 'public'
             AND (
               (table_name = 'sessions' AND column_name = 'group_id')
               OR (table_name = 'projects' AND column_name = 'ai_verification_report')
               OR (table_name = 'community_credit_events' AND column_name = 'id')
               OR (table_name = 'community_recordings' AND column_name = 'id')
             )`
        );
        const rows = res.rows;
        return {
          hasGroupIdColumn: rows.some(
            (r) => r.table_name === 'sessions' && r.column_name === 'group_id'
          ),
          hasProjectReportColumn: rows.some(
            (r) =>
              r.table_name === 'projects' &&
              r.column_name === 'ai_verification_report'
          ),
          hasCommunityCreditTable: rows.some(
            (r) => r.table_name === 'community_credit_events'
          ),
          hasCommunityRecordingsTable: rows.some(
            (r) => r.table_name === 'community_recordings'
          ),
        };
      } catch {
        return {
          hasGroupIdColumn: false,
          hasProjectReportColumn: false,
          hasCommunityCreditTable: false,
          hasCommunityRecordingsTable: false,
        };
      }
    })();
  }
  return capabilitiesPromise;
}
