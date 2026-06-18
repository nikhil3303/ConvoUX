import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

async function dump() {
    const db = await open({ filename: 'kallos.sqlite', driver: sqlite3.Database });
    console.log("--- ProcessDetailsTable for objective ---");
    console.log(await db.all("SELECT * FROM ProcessDetailsTable WHERE ProcessID=1"));
    console.log("--- ProcessDetailsTable for checkin ---");
    console.log(await db.all("SELECT * FROM ProcessDetailsTable WHERE ProcessID=5"));
    await db.close();
}
dump();