// Applies the Supabase migrations to a throwaway local Postgres and runs the
// access-rule tests in tests/db/*.test.sql. Needs initdb, pg_ctl and psql on PATH.
// Nothing outside a temporary directory is touched; the server listens on a
// private Unix socket only.
import {execFileSync, spawnSync} from "node:child_process";
import {mkdtempSync, readdirSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
for (const tool of ["initdb", "pg_ctl", "psql"]) {
  if (spawnSync(tool, ["--version"]).status !== 0) {
    console.error(`FAIL: ${tool} was not found. Install PostgreSQL 15 or newer and put its tools on PATH.`);
    process.exit(1);
  }
}

const dir = mkdtempSync(join(tmpdir(), "grwsure-db-"));
const data = join(dir, "data");
const port = "54329";
const psql = (db, file) => execFileSync("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-h", dir, "-p", port, "-U", "postgres", "-d", db, "-f", file], {stdio: ["ignore", "pipe", "pipe"], encoding: "utf8"});
let started = false, failed = false;
try {
  execFileSync("initdb", ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-sync"], {stdio: "ignore"});
  execFileSync("pg_ctl", ["-D", data, "-w", "-l", join(dir, "server.log"), "-o", `-p ${port} -k ${dir} -c listen_addresses=`, "start"], {stdio: "ignore"});
  started = true;
  const migrations = readdirSync(join(root, "supabase", "migrations")).filter(f => f.endsWith(".sql")).sort();
  if (migrations.length === 0) throw new Error("no migrations found");
  const tests = readdirSync(join(root, "tests", "db")).filter(f => f.endsWith(".test.sql")).sort();
  if (tests.length === 0) throw new Error("no database tests found");
  // Each test file gets a fresh database, so files cannot depend on each other.
  for (const [index, file] of tests.entries()) {
    const db = "test_" + index;
    execFileSync("psql", ["-X", "-q", "-h", dir, "-p", port, "-U", "postgres", "-d", "postgres", "-c", `create database ${db}`], {stdio: "ignore"});
    psql(db, join(root, "tests", "db", "supabase-stub.sql"));
    for (const migration of migrations) psql(db, join(root, "supabase", "migrations", migration));
    const out = psql(db, join(root, "tests", "db", file));
    if (!out.includes("ALL DATABASE TESTS PASSED")) throw new Error(`${file} did not reach its final check`);
    console.log(`PASS: ${file} (${migrations.length} migration${migrations.length === 1 ? "" : "s"} applied)`);
  }
} catch (error) {
  failed = true;
  console.error("FAIL: " + String(error.stderr || error.message).trim());
} finally {
  if (started) spawnSync("pg_ctl", ["-D", data, "-m", "immediate", "stop"], {stdio: "ignore"});
  rmSync(dir, {recursive: true, force: true});
}
process.exit(failed ? 1 : 0);
