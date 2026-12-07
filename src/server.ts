import express from 'express';
import { Pool } from 'pg';
import { createApp } from './http/app.ts';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const port = Number(process.env.PORT ?? 3000);
// Optional: the audit_retention connection that manual deletion needs (ADR-0006). Without it deletion returns 503.
const retentionPool = process.env.DATABASE_URL_RETENTION ? new Pool({ connectionString: process.env.DATABASE_URL_RETENTION }) : undefined;
const server = express().use(createApp(pool, { retentionPool }));
server.listen(port, () => { console.log(`audit-logs listening on :${port}`); });
