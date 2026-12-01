/**
 * Run a .sql file, or a single statement, against the Supabase database.
 *
 *   npm run db -- supabase/migrate_event_ops.sql
 *   npm run db -- "select count(*) from order_groups"
 *
 * Reads SUPABASE_DB_URL (or DATABASE_URL) from .env. The string holds your database
 * password, so it is never printed, not even on failure.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Client } from "pg";

/** Minimal .env reader. No dependency, and it ignores anything already set. */
async function loadEnv() {
  let text;
  try {
    text = await readFile(new URL("../.env", import.meta.url), "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const value = m[2].trim().replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

/** Keeps the password out of anything we print. */
const safeTarget = (url) => {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || 5432}${u.pathname}`;
  } catch {
    return "the configured database";
  }
};

async function main() {
  await loadEnv();

  const url = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error(
      "SUPABASE_DB_URL is not set.\n" +
        "Supabase dashboard -> Project Settings -> Database -> Connection string -> URI,\n" +
        "then put it in .env as SUPABASE_DB_URL=...",
    );
    process.exit(1);
  }

  const args = process.argv.slice(2).filter((a) => a !== "--query");
  const target = args.join(" ").trim();

  if (!target) {
    console.error('Usage: npm run db -- <file.sql>   |   npm run db -- "select 1"');
    process.exit(1);
  }

  // A path that exists is a file to run; anything else is SQL. npm strips
  // unknown flags like --query before the script sees them, differently per
  // shell, so the kind of argument is worked out here instead.
  let sql;
  let label;
  if (existsSync(target)) {
    sql = await readFile(target, "utf8");
    label = `Running ${target}`;
  } else {
    sql = target;
    label = "Running statement";
    if (/\.sql$/i.test(target)) {
      console.error(`No such file: ${target}`);
      process.exit(1);
    }
  }

  const client = new Client({
    connectionString: url,
    // Supabase terminates TLS with its own chain; verification is off for the
    // same reason psql uses sslmode=require against it.
    ssl: { rejectUnauthorized: false },
    statement_timeout: 120_000,
  });

  // RAISE NOTICE from a DO block or function arrives out of band.
  client.on("notice", (n) => {
    if (n.message) console.log(`  ${n.message}`);
  });

  try {
    await client.connect();
  } catch (e) {
    console.error(`Could not connect to ${safeTarget(url)}: ${e.message}`);
    process.exit(1);
  }

  console.log(`Connected to ${safeTarget(url)}`);
  console.log(label);

  try {
    // node-postgres sends a multi-statement string as one implicit
    // transaction, so a failure part-way rolls the whole file back.
    const result = await client.query(sql);
    const results = Array.isArray(result) ? result : [result];

    for (const r of results) {
      if (r.command === "SELECT" || (r.rows && r.rows.length)) {
        console.table(r.rows);
      } else if (r.command) {
        console.log(`${r.command} ${r.rowCount ?? ""}`.trim());
      }
    }
    console.log("Done.");
  } catch (e) {
    console.error(`SQL failed, nothing was applied: ${e.message}`);
    if (e.hint) console.error(`Hint: ${e.hint}`);
    if (e.position) console.error(`At character ${e.position}`);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main();
