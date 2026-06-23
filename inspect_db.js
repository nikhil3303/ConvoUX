import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

async function run() {
  const db = await open({
    filename: './kallos.sqlite',
    driver: sqlite3.Database
  });

  console.log("--- TABLES ---");
  const tables = await db.all("SELECT name FROM sqlite_master WHERE type='table'");
  console.log(tables);

  for (const table of tables) {
    console.log(`\n--- SCHEMA OF ${table.name} ---`);
    const schema = await db.all(`PRAGMA table_info(${table.name})`);
    console.log(schema);

    console.log(`\n--- ROWS OF ${table.name} ---`);
    const rows = await db.all(`SELECT * FROM ${table.name} LIMIT 10`);
    console.log(rows);
  }

  await db.close();
}

run().catch(console.error);
