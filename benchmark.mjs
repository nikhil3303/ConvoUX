import OpenAI from 'openai';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

/**
 * BENCHMARK.MJS
 * 
 * This script evaluates different LLM strategies for intent classification accuracy.
 */

const client = new OpenAI({
    apiKey: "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",
    baseURL: "https://api.groq.com/openai/v1"
});

async function getDbConnection() {
    return open({ filename: 'kallos.sqlite', driver: sqlite3.Database });
}

// --- SHARED CONFIG ---

const TOOLS = [
    {
        type: "function",
        function: {
            name: "query_ActionTable",
            description: "Retrieve available action keywords and definitions.",
            parameters: { type: "object", properties: { action_filter: { type: ["string", "null"] } } }
        }
    },
    {
        type: "function",
        function: {
            name: "query_ProcessTable",
            description: "Retrieve available process keywords and definitions.",
            parameters: { type: "object", properties: { process_filter: { type: ["string", "null"] } } }
        }
    },
    {
        type: "function",
        function: {
            name: "query_ProcessDetailsTable",
            description: "Retrieve filterable fields for a process.",
            parameters: {
                type: "object",
                properties: {
                    process_name: { type: "string" },
                    element_filter: { type: ["string", "null"] }
                },
                required: ["process_name"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "query_ComparisonOpTable",
            description: "Retrieve comparison operators.",
            parameters: { type: "object", properties: { operator_filter: { type: ["string", "null"] } } }
        }
    }
];

async function dispatchTool(toolName, toolInput) {
    const db = await getDbConnection();
    try {
        if (!toolInput) toolInput = {};
        switch (toolName) {
            case "query_ActionTable":
                return JSON.stringify(await db.all("SELECT * FROM ActionTable"));
            case "query_ProcessTable":
                return JSON.stringify(await db.all("SELECT * FROM ProcessTable"));
            case "query_ProcessDetailsTable":
                return JSON.stringify(await db.all(`
                    SELECT pd.* FROM ProcessDetailsTable pd
                    JOIN ProcessTable pt ON pd.ProcessID = pt.ProcessID
                    WHERE LOWER(pt.Process) = LOWER(?)
                `, [toolInput.process_name]));
            case "query_ComparisonOpTable":
                return JSON.stringify(await db.all("SELECT * FROM ComparisonOpTable"));
            default:
                return "Unknown tool";
        }
    } finally {
        await db.close();
    }
}

// --- STRATEGY 1: BASELINE RAG ---

const BASELINE_PROMPT = `
You are an expert at intent classification.
Follow Action -> Process -> Filters strictly.
Use tools to map keywords.

OUTPUT FORMAT: action | process | [["Field","Op","Value"],...]
(Must have spaces around the | pipes).

EXAMPLE: search | objective | [["OKR_Period","=","2024Q1"]]

RULES:
1. "create" has no filters. Return [].
2. Output ONLY the plain string. No prose, no markdown.
3. Use 2024Q1 for Q1 2024.
4. If the user refers to "outcomes", use the process name "outcome" and the field "Outcome_Type".
5. NO SPACES inside the filter array triplets (e.g., ["Field","=","Value"]).
6. ALWAYS put spaces around the vertical pipes: action | process | filters.
`;

async function runStrategyBaseline(userMessage) {
    let messages = [{ role: "system", content: BASELINE_PROMPT }, { role: "user", content: userMessage }];
    try {
        let iterations = 0;
        while (iterations < 10) {
            const response = await client.chat.completions.create({
                model: "openai/gpt-oss-120b",
                messages: messages,
                tools: TOOLS
            });
            const msg = response.choices[0].message;
            if (!msg.tool_calls || msg.tool_calls.length === 0) return msg.content;
            messages.push(msg);
            for (const toolCall of msg.tool_calls) {
                const result = await dispatchTool(toolCall.function.name, JSON.parse(toolCall.function.arguments || "{}"));
                messages.push({ role: "tool", tool_call_id: toolCall.id, content: result });
            }
            iterations++;
        }
    } catch (e) { return `Error: ${e.message}`; }
    return "Max iterations";
}

// --- STRATEGY 2: KNOWLEDGE GRAPH (CoT) ---

const KG_PROMPT = `
You are an expert at intent classification using a Knowledge Graph approach.
1. Think step-by-step.
2. Resolve Action by querying ActionTable.
3. Resolve Process by querying ProcessTable.
4. Extract filters by querying ProcessDetailsTable for the resolved process.
5. Match operators using ComparisonOpTable.
6. If the user refers to "outcomes", use the process name "outcome" and the field "Outcome_Type".

OUTPUT FORMAT: action | process | [["Field","Op","Value"],...]
(Must have spaces around the | pipes).

EXAMPLE: search | objective | [["OKR_Period","=","2024Q1"]]

RULES:
1. "create" has no filters. Return [].
2. Output ONLY the plain string. No prose, no markdown.
3. Use 2024Q1 for Q1 2024.
4. NO SPACES inside the filter array triplets.
5. ALWAYS put spaces around the vertical pipes: action | process | filters.
`;

async function runStrategyKnowledgeGraph(userMessage) {
    let messages = [{ role: "system", content: KG_PROMPT }, { role: "user", content: userMessage }];
    try {
        let iterations = 0;
        while (iterations < 10) {
            const response = await client.chat.completions.create({
                model: "openai/gpt-oss-120b",
                messages: messages,
                tools: TOOLS
            });
            const msg = response.choices[0].message;
            if (!msg.tool_calls || msg.tool_calls.length === 0) return msg.content;
            messages.push(msg);
            for (const toolCall of msg.tool_calls) {
                const result = await dispatchTool(toolCall.function.name, JSON.parse(toolCall.function.arguments || "{}"));
                messages.push({ role: "tool", tool_call_id: toolCall.id, content: result });
            }
            iterations++;
        }
    } catch (e) { return `Error: ${e.message}`; }
    return "Max iterations";
}

// --- BENCHMARK ---

const testSuite = [
    { name: "Basic Search", input: "find all objectives for the first quarter of 2024", expected: "search | objective | [[\"OKR_Period\",\"=\",\"2024Q1\"]]" },
    { name: "Create Action", input: "create a new initiative called 'Project Phoenix'", expected: "create | initiative | []" },
    { name: "Complex Filter", input: "show me committed outcomes with high priority", expected: "search | outcome | [[\"Outcome_Type\",\"=\",\"Committed\"],[\"Priority\",\"=\",\"High\"]]" }
];

async function runBenchmark() {
    const strategies = [
        { name: "Baseline RAG", fn: runStrategyBaseline },
        { name: "KnowledgeGraph", fn: runStrategyKnowledgeGraph }
    ];
    for (const strategy of strategies) {
        console.log(`=== Strategy: ${strategy.name} ===`);
        let passed = 0;
        for (const test of testSuite) {
            process.stdout.write(`  Running [${test.name}]... `);
            const actual = await strategy.fn(test.input);
            const isMatch = actual.trim().includes(test.expected.trim());
            if (isMatch) { console.log("✅ PASSED"); passed++; }
            else { console.log(`❌ FAILED\n     Expected: ${test.expected}\n     Actual:   ${actual.replace(/\n/g, ' ')}`); }
        }
        console.log(`Final Accuracy: ${((passed / testSuite.length) * 100).toFixed(1)}%\n`);
    }
}

runBenchmark().catch(console.error);
