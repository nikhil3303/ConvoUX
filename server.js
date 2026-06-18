import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import databaseHelper from './DatabaseFactory.js';
import OpenAI from 'openai';
import { extractActionText, extractProcessText } from './IntentExtractor.js';

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static('public')); // Serves frontend assets automatically

const client = new OpenAI({
    apiKey: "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",
    baseURL: "https://api.groq.com/openai/v1"
});

// System Prompt
const SYSTEM_PROMPT = fs.readFileSync('prompt.txt', 'utf8');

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




// Router for incoming Tool Execution Callouts
async function dispatchTool(toolName, toolInput) {
    if (!toolInput) toolInput = {};
    const appDb = new databaseHelper("kallos.sqlite");

    switch (toolName) {
        case "query_ActionTable":
            return JSON.stringify(await appDb.query_ActionTable(toolInput.action_filter));
        case "query_ProcessTable":
            return JSON.stringify(await appDb.query_ProcessTable(toolInput.process_filter));
        case "query_ProcessDetailsTable":
            return JSON.stringify(await appDb.query_ProcessDetailsTable(toolInput.process_name, toolInput.element_filter));
        case "query_ComparisonOpTable":
            return JSON.stringify(await appDb.query_ComparisonOpTable(toolInput.operator_filter));
        default:
            throw new Error(`Unknown tool: ${toolName}`);
    }

    const appDb = null;
}

// Main Agent Orchestration loop
async function runAgent(userMessage) {
    const action = extractActionText(userMessage) || "search";
    const processName = extractProcessText(userMessage) || "objective";

    const hybridSystemPrompt = `
You are an expert at intent classification.
The Action and Process have already been extracted for you.
Your task is to extract the Filters ONLY.

[ACTION]: ${action}
[PROCESS]: ${processName}

OUTPUT FORMAT: ${action} | ${processName} | [["Field","Op","Value"],...]
(Must have spaces around the | pipes).

RULES:
1. If the action is "create", return [].
2. Output ONLY the plain string. No prose, no markdown.
3. Use 2024Q1 for Q1 2024.
4. If the process is "outcome", use the field "Outcome_Type" for the status filter.
5. NO SPACES inside the filter array triplets (e.g., ["Field","=","Value"]).
6. ALWAYS put spaces around the vertical pipes.
7. Use tools to map user field references to the correct Element names.
`;

    let messages = [
        { role: "system", content: hybridSystemPrompt },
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
app.post('/api/input', async (req, res) => {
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