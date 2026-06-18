import { open } from 'sqlite';
import sqlite3 from 'sqlite3';

export default class databaseHelper {
  constructor(filePath) {
    this.filePath = filePath;
  }

    // Database Connection Helper
    async getDbConnection() {
        return open({
            filename: this.filePath,
            driver: sqlite3.Database
        });
    }

    // Context database operational mappings
    async query_ActionTable(action_filter) {
        const db = await getDbConnection();
        let rows;
        if (action_filter) {
            rows = await db.all("SELECT * FROM ActionTable WHERE LOWER(Action) = ?", [action_filter.toLowerCase()]);
        } else {
            rows = await db.all("SELECT * FROM ActionTable");
        }
        await db.close();
        return rows.map(row => ({
            action: row.Action,
            description: row.Description,
            synonyms: parseSynonyms(row.Synonyms)
        }));
}

    async query_ProcessTable(process_filter) {
        const db = await getDbConnection();
        let rows;
        if (process_filter) {
            rows = await db.all("SELECT * FROM ProcessTable WHERE LOWER(Process) = ?", [process_filter.toLowerCase()]);
        } else {
            rows = await db.all("SELECT * FROM ProcessTable");
        }
        await db.close();
        return rows.map(row => ({
            process: row.Process,
            description: row.Description,
            synonyms: parseSynonyms(row.Synonyms)
        }));
}

    async query_ProcessDetailsTable(process_name, element_filter) {
        const db = await getDbConnection();
        let rows;
        if (element_filter) {
            rows = await db.all(`
                SELECT pd.* FROM ProcessDetailsTable pd
                JOIN ProcessTable pt ON pd.ProcessID = pt.ProcessID
                WHERE LOWER(pt.Process) = LOWER(?) AND LOWER(pd.Element) = LOWER(?)
            `, [process_name, element_filter]);
        } else {
            rows = await db.all(`
                SELECT pd.* FROM ProcessDetailsTable pd
                JOIN ProcessTable pt ON pd.ProcessID = pt.ProcessID
                WHERE LOWER(pt.Process) = LOWER(?)
            `, [process_name]);
        }
        await db.close();
        return rows.map(row => ({
            element: row.Element,
            synonyms: parseSynonyms(row.Synonyms),
            data_type: row.DataType,
            description: row.Description
        }));
}

    async query_ComparisonOpTable(operator_filter) {
        const db = await getDbConnection();
        let rows;
        if (operator_filter) {
            rows = await db.all("SELECT * FROM ComparisonOpTable WHERE OperatorSymbol = ?", [operator_filter]);
        } else {
            rows = await db.all("SELECT * FROM ComparisonOpTable");
        }
        await db.close();
        return rows.map(row => ({
            operator_symbol: row.OperatorSymbol,
            description: row.Description,
            synonyms: parseSynonyms(row.Synonyms)
        }));
    }    
}