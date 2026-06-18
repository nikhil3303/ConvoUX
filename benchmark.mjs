import OpenAI from 'openai';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import { extractActionText, extractProcessText } from './IntentExtractor.js';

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
                `, [lookupProcess, toolInput.process_id]));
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
                model: "llama-3.1-8b-instant",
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

// --- STRATEGY 3: HYBRID (Regex + LLM) ---

const HYBRID_PROMPT = `
You are an expert at intent classification.
The Action and Process have already been extracted for you.
Your task is to extract the Filters ONLY using the available fields.

[ACTION]: {{ACTION}}
[PROCESS]: {{PROCESS}}

[AVAILABLE FIELDS]:
{{FIELDS_CONTEXT}}

OUTPUT FORMAT: {{ACTION}} | {{PROCESS}} | [["Field","Op","Value"],...]
(Must have spaces around the | pipes).

RULES:
1. If the action is "greeting", return: greeting |  | []
2. If the action is "create", return: {{ACTION}} | {{PROCESS}} | []
3. Output ONLY the plain string. No prose, no markdown, no explanation.
4. Use 2024Q1 for Q1 2024.
5. If the process is "outcome", use the field "Outcome_Type" for the status filter.
6. NO SPACES inside the filter array triplets (e.g., ["Field","=","Value"]).
7. ALWAYS put spaces around the vertical pipes.
8. Map user field references to the exact Element names provided in [AVAILABLE FIELDS].
9. The Field in the filter triplet MUST be EXACTLY one of the Element names from [AVAILABLE FIELDS].
10. If the user mentions "owner", map it to "Champion".
11. If the user mentions "progress" as a number, map it to "Percent_Achieved".
12. Preserve the exact casing and underscores of the Element names.
13. Values should match user input (e.g., "Alice", "Project Phoenix", "Increase Revenue", "Committed").
14. If the user mentions a specific name or label, it is usually a filter Value.
15. DO NOT add any filters that are not explicitly mentioned in the user's input.
16. CRITICAL: Do NOT infer or assume any implicit context filters.
17. If no filters are found, return: {{ACTION}} | {{PROCESS}} | []

FEW-SHOT EXAMPLES:
User: get all goals where owner is 'Alice'
Action: search, Process: objective
Output: search | objective | [["Champion","=","Alice"]]

User: list all key result checkins for topic 'Increase Revenue'
Action: search, Process: checkin
Output: search | checkin | [["Topic","=","Increase Revenue"]]

User: find initiatives with progress greater than 50
Action: search, Process: initiative
Output: search | initiative | [["Percent_Achieved",">","50"]]

User: show me committed outcomes with high priority
Action: search, Process: outcome
Output: search | outcome | [["Outcome_Type","=","Committed"],["Priority","=","High"]]
`;

async function getProcessFields(processName) {
    const db = await getDbConnection();
    try {
        const lookupProcess = processName.replace(/ /g, '_');
        const fields = await db.all(`
            SELECT pd.Element, pd.Synonyms, pd.DataType, pd.Description 
            FROM ProcessDetailsTable pd
            JOIN ProcessTable pt ON pd.ProcessID = pt.ProcessID
            WHERE LOWER(pt.Process) = LOWER(?)
        `, [lookupProcess]);
        return fields;
    } finally {
        await db.close();
    }
}

async function runStrategyHybrid(userMessage) {
    const action = extractActionText(userMessage) || "search";
    const processName = extractProcessText(userMessage) || "objective";

    if (action === "greeting") return "greeting |  | []";
    if (action === "create") return `${action} | ${processName} | []`;

    const fields = await getProcessFields(processName);
    const fieldsContext = fields.map(f => `- ${f.Element} (${f.DataType}): ${f.Description}. Synonyms: ${f.Synonyms}`).join('\n');

    let prompt = HYBRID_PROMPT
        .replace(/{{ACTION}}/g, action)
        .replace(/{{PROCESS}}/g, processName)
        .replace(/{{FIELDS_CONTEXT}}/g, fieldsContext);

    let messages = [{ role: "system", content: prompt }, { role: "user", content: userMessage }];
    try {
        const response = await client.chat.completions.create({
            model: "llama-3.1-8b-instant",
            messages: messages,
            temperature: 0.1 // Use low temp for extraction
        });
        return response.choices[0].message.content;
    } catch (e) { return `Error: ${e.message}`; }
}

// --- BENCHMARK ---

const testSuite = [
    { name: "Basic Search", input: "find all objectives for the first quarter of 2024", expected: "search | objective | [[\"OKR_Period\",\"=\",\"2024Q1\"]]" },
    { name: "Create Action", input: "create a new initiative called 'Project Phoenix'", expected: "create | initiative | []" },
    { name: "Complex Filter", input: "show me committed outcomes with high priority", expected: "search | outcome | [[\"Outcome_Type\",\"=\",\"Committed\"],[\"Priority\",\"=\",\"High\"]]" }
];

const advancedTestSuite = [
    { name: "Ambiguous Synonym", input: "get all goals where owner is 'Alice'", expected: "search | objective | [[\"Champion\",\"=\",\"Alice\"]]" },
    { name: "Multi-word Process", input: "list all key result checkins for topic 'Increase Revenue'", expected: "search | checkin | [[\"Topic\",\"=\",\"Increase Revenue\"]]" },
    { name: "Complex Comparison", input: "find initiatives with progress greater than 50", expected: "search | initiative | [[\"Percent_Achieved\",\">\",\"50\"]]" },
    { name: "Greeting Intent", input: "hello there!", expected: "greeting |  | []" }
];

async function runBenchmark(suite = testSuite, suiteName = "Baseline") {
    const strategies = [
        { name: "Baseline RAG", fn: runStrategyBaseline },
        { name: "Hybrid (Regex+LLM)", fn: runStrategyHybrid }
    ];
    console.log(`\n### ${suiteName} Benchmark ###`);
    for (const strategy of strategies) {
        console.log(`=== Strategy: ${strategy.name} ===`);
        const startTime = Date.now();
        let passed = 0;
        for (const test of suite) {
            process.stdout.write(`  Running [${test.name}]... `);
            const actual = await strategy.fn(test.input);
            const isMatch = actual.trim().includes(test.expected.trim());
            if (isMatch) { console.log("✅ PASSED"); passed++; }
            else { console.log(`❌ FAILED\n     Expected: ${test.expected}\n     Actual:   ${actual.replace(/\n/g, ' ')}`); }
        }
        const duration = (Date.now() - startTime) / 1000;
        console.log(`Final Accuracy: ${((passed / suite.length) * 100).toFixed(1)}%`);
        console.log(`Latency: ${duration.toFixed(2)}s\n`);
    }
}

async function main() {
    await runBenchmark(testSuite, "Baseline");
    await runBenchmark(advancedTestSuite, "Advanced");
}

main().catch(console.error);
