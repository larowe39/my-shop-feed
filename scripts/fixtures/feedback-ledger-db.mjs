import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../../supabase/migrations/20261220000100_add_private_feedback_ledger.sql", import.meta.url), "utf8");

export async function openFeedbackLedgerFixture() {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';`);
    await db.exec(migration);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export function asLedgerViewer(db, viewerId, sql, args = []) {
  return db.transaction(async (tx) => {
    if (viewerId) {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [viewerId]);
    } else {
      await tx.exec("set local role anon");
    }
    return tx.query(sql, args);
  });
}

export function readOperatorLedger(db) {
  return db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    return (await tx.query("select id, surface, kind, body, created_at::text from public.feedback_ledger order by created_at, id")).rows;
  });
}
