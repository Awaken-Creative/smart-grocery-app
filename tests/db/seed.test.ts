import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { asUser, createDb } from "./harness";

describe("seed.sql", () => {
  it("loads sample data that is clearly marked as sample", async () => {
    const db = await createDb();
    // Stand-ins for Supabase's auth.users columns and pgcrypto in the extensions schema.
    await db.exec(`
      alter table auth.users add column instance_id uuid, add column aud text, add column role text,
        add column encrypted_password text, add column email_confirmed_at timestamptz,
        add column raw_app_meta_data jsonb, add column created_at timestamptz, add column updated_at timestamptz;
      create schema extensions;
      create function extensions.gen_salt(text) returns text language sql as $$ select 'salt' $$;
      create function extensions.crypt(text, text) returns text language sql as $$ select 'hash' $$;
    `);
    await db.exec(readFileSync(path.resolve(import.meta.dirname, "../../supabase/seed.sql"), "utf8"));
    const demo = "11111111-1111-4111-8111-111111111111";
    const rows = await asUser(db, demo, async () => {
      const lists = (await db.query<{ name: string; is_sample: boolean }>("select name, is_sample from grocery_lists")).rows;
      const sources = (await db.query<{ s: string }>("select distinct estimated_price_source::text as s from grocery_list_items")).rows;
      const recipes = (await db.query<{ is_sample: boolean }>("select is_sample from recipes")).rows;
      return { lists, sources, recipes };
    });
    expect(rows.lists).toEqual([{ name: "This week (Sample)", is_sample: true }]);
    expect(rows.sources).toEqual([{ s: "estimated" }]);
    expect(rows.recipes).toEqual([{ is_sample: true }]);
  });
});
