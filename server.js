import express from 'express';
import cors from 'cors';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import OpenAI from 'openai';

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public')); // Serves frontend assets automatically

const client = new OpenAI({
    apiKey: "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",
    baseURL: "https://api.groq.com/openai/v1"
});

// Database Connection Helper
async function getDbConnection() {
    return open({
        filename: 'kallos.sqlite',
        driver: sqlite3.Database
    });
}

// Helper to safely parse synonyms which can be JSON arrays or plain strings
function parseSynonyms(synonyms) {
    if (!synonyms) return [];
    try {
        const parsed = JSON.parse(synonyms);
        if (Array.isArray(parsed)) return parsed;
        return [parsed.toString()];
    } catch (e) {
        // Not a valid JSON array/string, treat as a single synonym if it's not empty
        const trimmed = synonyms.trim();
        return trimmed ? [trimmed] : [];
    }
}

// System Prompt & Tool definitions matching Python setup
const SYSTEM_PROMPT = `
You are an expert at intent classification.

You are tasked with parsing a natural language input and extracting a structured intent by identifying an action,
a process, and optional filters (if applicable).
You should always execute tools natively to retrieve the context and map the user's query to the best matching keywords.
You are strictly bounded by the keywords and field names returned by the tools. Do not invent, assume, or hallucinate values.

CRITICAL OPERATIONAL REQUIREMENT: 
Never output text-based function calls, pseudo-code blocks, or custom tags like "<function=...>" or "</function>". 
You must trigger tools strictly through the native parallel function-calling platform feature.

[STEP 1 – ACTION]
Use the query_ActionTable tool (omit action_filter to retrieve all) and look for a direct keyword match against the user's input.
    - If no direct match is found, inspect the synonyms returned and look for a synonym match.
      (Use synonym match ONLY if there is no direct keyword match.)
    - If no direct or synonym match exists, use the closest semantic meaning from the descriptions returned.

[STEP 2 – PROCESS]
Only after the action is confirmed, use the query_ProcessTable tool (omit process_filter to retrieve all) and look for a
direct keyword match against the user's input.
    - If no direct match is found, inspect the synonyms returned and look for a synonym match.
      (Use synonym match ONLY if there is no direct keyword match.)
    - If no direct or synonym match exists, use the closest semantic meaning from the descriptions returned.

[STEP 3 – FILTERS]
Proceed to this step ONLY after both action and process are confirmed.
SKIP this step entirely (return filters as []) if the action is "create" — create has no filters.

To extract filters:
    1. Use the query_ProcessDetailsTable tool with the resolved process name to retrieve all filterable fields
       (Element names, their synonyms, data types, and descriptions) for that process.
    2. For each filter condition found in the user's input:
         a. Match the user's field reference to an Element or its synonyms from the tool result.
         b. Identify the comparison operator phrasing (e.g. "more than", "equals", "before").
            Use the query_ComparisonOpTable tool to retrieve the operator symbols and their synonyms, then map
            the user's phrasing to the correct operator symbol (=, !=, >, <, >=, <=).
         c. Extract the match value, preserving its original casing and format.
         d. Form a triplet: ["Element_name", "operator_symbol", "match_value"]
    3. Collect all triplets into the filter array. If no filter conditions are present or can be
       determined, return [].

[OUTPUT FORMAT]
Always return output as a plain table with no prose, markdown formatting, or explanation:

action | process | filter_array[]

A single input may yield multiple filter triplets. Always output filters as an array, e.g.:
search | objective | [["OKR_Period","=","2024Q1"],["Outcome_Type","=","Committed"]]

[RULES]
    1. Follow steps strictly in order: Action → Process → Filters.
    2. Extract only one action and one process per query.
    3. To determine the intent:
        - Use the tool to retrieve the list of keywords and look for a direct match against any of it.
        - If no direct match is found, you are required to retrieve the synonyms using the tool and look for a match.
          (Only use synonym match if there is no direct keyword match.)
        - If no direct or synonym match exists, use the closest semantic meaning. Use the tools available to retrieve
          the descriptions as additional context.
    4. Keywords and synonym matching are case-insensitive, but extracted values must preserve original casing intent.
    5. Do not write out syntax blocks like <function> in text. Use native API tools.
    6. If semantic confidence is low, ask the user for clarification. Clarification should be requested exactly once.
    7. If the process match is ambiguous (e.g. "items", "things") or there are multiple conflicting action or process
       entities, return the ambiguous part of the query back to the user for disambiguation before proceeding.
       If the user's clarification response is still insufficient, return: "Cannot be determined"
    8. "create" action has no filters — in such cases only the action and process keywords need to be extracted.
    9. For filter field names in the output, always use the exact Element name as returned by query_ProcessDetailsTable.
    10. For operator symbols in the output, always use the exact symbol as returned by query_ComparisonOpTable.
`;

const TOOLS = [
    {
        type: "function",
        function: {
            name: "query_ActionTable",
            description: "Retrieve available action keywords and definitions from ActionTable. Call this when you need to understand what actions are available or to map user phrasing to an action.",
            parameters: {
                type: "object",
                properties: {
                    action_filter: { 
                        type: "string",
                        description: "Optional. A specific action keyword to look up for context (description or synonyms). Omit this entire key completely if you want to retrieve all available actions."
                    }
                }
            }
        }
    },
    {
        type: "function",
        function: {
            name: "query_ProcessTable",
            description: "Retrieve available process keywords and definitions from ProcessTable. Call this to understand what processes are available or to map user phrasing to an available process.",
            parameters: {
                type: "object",
                properties: {
                    process_filter: { 
                        type: "string",
                        description: "Optional. A specific process keyword to look up for context (description or synonyms). Omit this entire key completely if you want to retrieve all available processes."
                    }
                }
            }
        }
    },
    {
        type: "function",
        function: {
            name: "query_ProcessDetailsTable",
            description: "Retrieve filterable fields (elements) available for a specific process from ProcessDetailsTable. Call this during the Filters step after the process has been resolved.",
            parameters: {
                type: "object",
                properties: {
                    process_name: { 
                        type: "string", 
                        description: "Required. The resolved process keyword (e.g. 'objective', 'key_result', 'initiative') whose detail fields should be retrieved."
                    },
                    element_filter: { 
                        type: "string",
                        description: "Optional. A specific element/field name to look up for context. Omit this entire key completely if you want to retrieve all elements for the process."
                    }
                },
                required: ["process_name"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "query_ComparisonOpTable",
            description: "Retrieve comparison operators and their synonyms from ComparisonOpTable. Call this during the Filters step to map user comparison phrasing to the correct operator symbol.",
            parameters: {
                type: "object",
                properties: {
                    operator_filter: { 
                        type: "string",
                        description: "Optional. A specific operator symbol to look up (e.g. '=', '>'). Omit this entire key completely if you want to retrieve all operators."
                    }
                }
            }
        }
    }
];

// Context database operational mappings
async function query_ActionTable(action_filter) {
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

async function query_ProcessTable(process_filter) {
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

async function query_ProcessDetailsTable(process_name, element_filter) {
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

async function query_ComparisonOpTable(operator_filter) {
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

// Router for incoming Tool Execution Callouts
async function dispatchTool(toolName, toolInput) {
    if (!toolInput) toolInput = {};
    switch (toolName) {
        case "query_ActionTable":
            return JSON.stringify(await query_ActionTable(toolInput.action_filter));
        case "query_ProcessTable":
            return JSON.stringify(await query_ProcessTable(toolInput.process_filter));
        case "query_ProcessDetailsTable":
            return JSON.stringify(await query_ProcessDetailsTable(toolInput.process_name, toolInput.element_filter));
        case "query_ComparisonOpTable":
            return JSON.stringify(await query_ComparisonOpTable(toolInput.operator_filter));
        default:
            throw new Error(`Unknown tool: ${toolName}`);
    }
}

// Main Agent Orchestration loop
async function runAgent(userMessage) {
    let messages = [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userMessage }
    ];

    while (true) {
        const response = await client.chat.completions.create({
            model: "openai/gpt-oss-120b",
            messages: messages,
            tools: TOOLS
        });

        const msg = response.choices[0].message;

        if (!msg.tool_calls || msg.tool_calls.length === 0) {
            return msg.content;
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
app.post('/api/classify', async (req, res) => {
    try {
        const { message } = req.body;
        if (!message) {
            return res.status(400).json({ error: "Missing required parameter 'message'." });
        }
        const output = await runAgent(message);
        res.json({ output });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server listening at http://localhost:${PORT}`);
});