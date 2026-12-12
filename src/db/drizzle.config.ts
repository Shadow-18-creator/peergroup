import { defineConfig } from 'drizzle-kit';
import dotenv from 'dotenv';
dotenv.config();

const host = process.env.SQL_HOST || '127.0.0.1';
const useSsl =
  process.env.SQL_SSL === 'true' ||
  (process.env.SQL_SSL !== 'false' &&
    host !== '127.0.0.1' &&
    host !== 'localhost' &&
    !host.startsWith('/cloudsql/'));

export default defineConfig({
  schema: './src/db/schema.ts',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host,
    port: Number(process.env.SQL_PORT) || 5432,
    user: process.env.SQL_ADMIN_USER || process.env.SQL_USER || 'postgres',
    password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || '',
    database: process.env.SQL_DB_NAME || 'postgres',
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  },
});
