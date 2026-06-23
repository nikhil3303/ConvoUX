import initSqlJs from 'sql.js';
import fs from 'fs';

let db = null;
let SQL = null;

async function initDatabase(filePath) {
    if (!SQL) {
        SQL = await initSqlJs();
    }
    
    if (fs.existsSync(filePath)) {
        const fileBuffer = fs.readFileSync(filePath);
        db = new SQL.Database(fileBuffer);
    } else {
        db = new SQL.Database();
    }
    return db;
}

export default class databaseHelper {
    constructor(filePath) {
        this.filePath = filePath;
        this.db = null;
        this.initialized = false;
    }

    async ensureInitialized() {
        if (!this.initialized) {
            this.db = await initDatabase(this.filePath);
            this.initialized = true;
        }
    }

    // Query all rows from the database
    async all(sql, params = []) {
        await this.ensureInitialized();
        try {
            const stmt = this.db.prepare(sql);
            // Replace undefined with null for sql.js compatibility
            const boundParams = params.map(p => p === undefined ? null : p);
            stmt.bind(boundParams);
            const results = [];
            while (stmt.step()) {
                results.push(stmt.getAsObject());
            }
            stmt.free();
            return results;
        } catch (err) {
            console.error(`Database query error: ${err.message || err}`);
            throw err;
        }
    }

    // Query a single row from the database
    async get(sql, params = []) {
        await this.ensureInitialized();
        try {
            const stmt = this.db.prepare(sql);
            // Replace undefined with null for sql.js compatibility
            const boundParams = params.map(p => p === undefined ? null : p);
            stmt.bind(boundParams);
            let result = null;
            if (stmt.step()) {
                result = stmt.getAsObject();
            }
            stmt.free();
            return result;
        } catch (err) {
            console.error(`Database query error: ${err.message || err}`);
            throw err;
        }
    }

    async run(sql, params = []) {
        await this.ensureInitialized();
        try {
            const stmt = this.db.prepare(sql);
            // Replace undefined with null for sql.js compatibility
            const boundParams = params.map(p => p === undefined ? null : p);
            stmt.bind(boundParams);
            stmt.step();
            stmt.free();
            this.save();
            return { changes: this.db.getRowsModified() };
        } catch (err) {
            console.error(`Database query error: ${err.message || err}`);
            throw err;
        }
    }

    // Save database to file
    save() {
        if (this.db) {
            const data = this.db.export();
            const buffer = Buffer.from(data);
            fs.writeFileSync(this.filePath, buffer);
        }
    }

    // Close the database connection
    close() {
        if (this.db) {
            this.save();
            this.db.close();
            this.db = null;
            this.initialized = false;
        }
    }
}