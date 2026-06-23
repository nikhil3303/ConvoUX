import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import databaseHelper from './DatabaseFactory.js';
import OpenAI from 'openai';
import { extractActionText, extractProcessText } from './IntentExtractor.js';
import { TOOLS } from './tools.js';

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static('public')); // Serves frontend assets automatically

process.loadEnvFile();

// Validate required environment variables
if (!process.env.apiKey || !process.env.baseURL) {
    console.error('❌ CRITICAL: Missing required environment variables!');
    console.error('   Required: apiKey, baseURL');
    console.error('   Found:', {
        apiKey: process.env.apiKey ? '✓ set' : '✗ missing',
        baseURL: process.env.baseURL ? '✓ set' : '✗ missing'
    });
    throw new Error('Missing required API credentials in .env file');
}

const client = new OpenAI({
    apiKey: process.env.apiKey,
    baseURL: process.env.baseURL
});

// Set default paths for prompt and database
const promptPath = process.env.promptPath || './prompt.txt';
const databasePath = process.env.databasePath || './kallos.sqlite';
const llmModel = process.env.llmModel || 'llama-3.3-70b-versatile';

let SYSTEM_PROMPT;
try {
    SYSTEM_PROMPT = fs.readFileSync(promptPath, 'utf8');
} catch (err) {
    console.error(`Error reading prompt file from ${promptPath}:`, err.message);
    SYSTEM_PROMPT = 'You are an expert at intent classification. Parse natural language input and extract structured intent.';
}

const SYSTEM_TOOLS = TOOLS; // Tool definitions for agentic workflow


async function dispatchTool(toolName, toolInput) {
    const db = new databaseHelper(databasePath);

    try {
        if (!toolInput) toolInput = {};
        let lookupProcess = toolInput.process_name ? toolInput.process_name.replace(/ /g, '_') : null;
        if (lookupProcess === 'checkin') lookupProcess = 'checkin';
        switch (toolName) {
            case "query_ActionTable":
                return JSON.stringify(await db.all("SELECT * FROM ActionTable"));
            case "query_ProcessTable":
                return JSON.stringify(await db.all("SELECT * FROM ProcessTable"));
            case "query_ProcessDetailsTable":
                return JSON.stringify(await db.all(`
                    SELECT pd.* FROM ProcessDetailsTable pd
                    JOIN ProcessTable pt ON pd.ProcessID = pt.ProcessID
                    WHERE LOWER(pt.Process) = LOWER(?) OR pt.ProcessID = ?
                `, [lookupProcess, toolInput.process_id || null]));
            case "query_ComparisonOpTable":
                return JSON.stringify(await db.all("SELECT * FROM ComparisonOpTable"));
            default:
                return "Unknown tool";
        }
    } finally {
        db.close();
    }
}


// Main Agent Orchestration loop
async function runAgent(userMessage) {
    const action = extractActionText(userMessage);
    const processName = extractProcessText(userMessage);

    // GUARDRAIL: If action is empty
    if (!action) {
        return "Cannot be answered: The query does not contain a clear action (create, search, modify, delete).";
    }
    
    // GUARDRAIL: If process is empty
    if (!processName) {
        return "Clarification needed: Which entity do you want to work with? (objective, key result, initiative, outcome, or review meeting)";
    }

    const dynamicSystemPrompt = `
You are an expert at intent classification.
The Action and Process have already been extracted for you.
Your task is to extract the Filters ONLY from the user's query.

[ACTION]: ${action}
[PROCESS]: ${processName}

OUTPUT FORMAT: ${action} | ${processName} | [["Field","Op","Value"],...]
(Must have spaces around the | pipes)

CRITICAL RULES:
1. If the action is "create", ALWAYS return empty filters: []
2. Output ONLY the result string. No prose, no markdown, no explanation.
3. NO SPACES inside filter triplets. Example: ["Owner","=","alice"] NOT ["Owner", "=", "alice"]
4. ALWAYS put spaces around vertical pipes. Example: action | process | []
5. Map field names using the tools - get ProcessDetailsTable for exact Element names.
6. Map operators using the tools - get ComparisonOpTable for exact symbols.
7. Date format: Use YYYY-MM-DD for dates, YYYYQ# for quarters (e.g., 2024Q1).

FEW-SHOT EXAMPLES:
- INPUT: "Find objectives where priority = high" | ACTION: search | PROCESS: objective
  OUTPUT: search | objective | [["Priority","=","high"]]

- INPUT: "Create a new initiative" | ACTION: create | PROCESS: initiative  
  OUTPUT: create | initiative | []

- INPUT: "Show key results where completion > 50 and owner = team" | ACTION: search | PROCESS: key_result
  OUTPUT: search | key_result | [["Completion",">","50"],["Owner","=","team"]]

- INPUT: "Delete meeting where status != pending" | ACTION: delete | PROCESS: review_meeting
  OUTPUT: delete | review_meeting | [["Status","!=","pending"]]

NEVER HALLUCINATE: If you cannot confidently map a field or operator, return empty filters [].
Use the tools to validate field names exist in ProcessDetailsTable for this process.
    `;

    let messages = [
        { role: "system", content: dynamicSystemPrompt },
        { role: "user", content: userMessage }
    ];

    while (true) {
        const response = await client.chat.completions.create({
            model: llmModel,
            messages: messages,
            tools: TOOLS
        });

        const msg = response.choices[0].message;

        if (!msg.tool_calls || msg.tool_calls.length === 0) {
            // Parse and validate the output
            const output = msg.content?.trim() || '';
            console.log(`[LLM Output] ${output}`);
            
            // Expected format: action | process | [["Field","Op","Value"],...]
            const parts = output.split(' | ');
            if (parts.length === 3) {
                const [outAction, outProcess, filterStr] = parts;
                
                // Validate format
                if (outAction.trim() === action && outProcess.trim() === processName) {
                    try {
                        const filters = JSON.parse(filterStr.trim());
                        if (Array.isArray(filters)) {
                            console.log(`[Validated] ${action} | ${processName} | ${JSON.stringify(filters)}`);
                            return output;
                        }
                    } catch (e) {
                        console.error(`[Parse Error] Failed to parse filters: ${e.message}`);
                        return `${action} | ${processName} | []`;
                    }
                }
            }
            
            // Fallback: return best-effort output
            return output || `${action} | ${processName} | []`;
        }

        messages.push(msg);

        for (const toolCall of msg.tool_calls) {
            const toolName = toolCall.function.name;
            const toolInput = JSON.parse(toolCall.function.arguments);

            console.log(`[Tool call] ${toolName}`, toolInput);
            const result = await dispatchTool(toolName, toolInput);
            console.log(`[Tool result] retrieved successfully.`);

            messages.push({
                role: "tool",
                tool_call_id: toolCall.id,
                content: result
            });
        }
    }
}

// Express Endpoint mapping
app.post('/api/input', async (req, res) => {
    try {
        const { message } = req.body;
        if (!message) {
            return res.status(400).json({ error: "Missing required parameter 'message'." });
        }
        
        const startTime = Date.now();
        let output;
        try {
            output = await runAgent(message);
        } catch (agentError) {
            console.error('[Agent Error]', agentError.message);
            // Return a safe error response
            return res.status(500).json({ 
                error: agentError.message || 'Error processing request',
                details: agentError.response?.data || agentError.message 
            });
        }
        const latency = Date.now() - startTime;
        
        console.log(`[Latency] ${latency}ms for query: "${message}"`);
        
        res.json({ 
            output,
            latency_ms: latency
        });
    } catch (error) {
        console.error('[API Error]', error);
        res.status(500).json({ error: error.message });
    }
});

// Alias for /api/classify (matches frontend expectation)
app.post('/api/classify', async (req, res) => {
    try {
        const { message } = req.body;
        if (!message) {
            return res.status(400).json({ error: "Missing required parameter 'message'." });
        }
        
        const startTime = Date.now();
        let output;
        try {
            output = await runAgent(message);
        } catch (agentError) {
            console.error('[Agent Error]', agentError.message);
            // Return a safe error response
            return res.status(500).json({ 
                error: agentError.message || 'Error processing request',
                details: agentError.response?.data || agentError.message 
            });
        }
        const latency = Date.now() - startTime;
        
        console.log(`[Latency] ${latency}ms for query: "${message}"`);
        
        res.json({ 
            output,
            latency_ms: latency
        });
    } catch (error) {
        console.error('[API Error]', error);
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`\n✅ Server listening at http://localhost:${PORT}`);
    console.log(`\n📋 Configuration:`);
    console.log(`   - LLM Model: ${llmModel}`);
    console.log(`   - Prompt File: ${promptPath}`);
    console.log(`   - Database: ${databasePath}`);
    console.log(`   - API Key: ${process.env.apiKey ? '✓ configured' : '✗ missing'}`);
    console.log(`   - Base URL: ${process.env.baseURL || 'default'}`);
    console.log(`\n🧪 Test the API with:`);
    console.log(`   curl -X POST http://localhost:${PORT}/api/input \\`);
    console.log(`     -H "Content-Type: application/json" \\`);
    console.log(`     -d '{"message": "Search for objectives"}'`);
    console.log(`\n`);
});