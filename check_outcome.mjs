import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

async function check() {
    const db = await open({
        filename: 'kallos.sqlite',
        driver: sqlite3.Database
    });

    console.log("=== Finding Outcome_Type ===");
    const rows = await db.all(`
        SELECT pt.Process, pd.Element, pd.Synonyms 
        FROM ProcessDetailsTable pd 
        JOIN ProcessTable pt ON pd.ProcessID = pt.ProcessID 
        WHERE pd.Element = 'Outcome_Type' OR pd.Synonyms LIKE '%outcome%'
    `);
    console.log(rows);

    await db.close();
}

check().catch(console.error);
