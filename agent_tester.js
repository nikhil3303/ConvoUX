import { extractActionText, extractProcessText } from './IntentExtractor.js';
import { TOOLS } from './tools.js';

// Mock OpenAI
const mockClient = {
    chat: {
        completions: {
            create: async ({ messages }) => {
                // If it's the first turn, simulate a completion
                const systemPrompt = messages[0].content;
                const userMessage = messages[1].content;
                
                // If action or process are missing, we should test what it returns
                // For now, return a mock response that echoes back the fields
                return {
                    choices: [{
                        message: {
                            content: `Mock response for: ${userMessage}`
                        }
                    }]
                };
            }
        }
    }
};

// Replicate the runAgent logic (simplified for testing)
async function runAgent(userMessage) {
    const action = extractActionText(userMessage);
    const processName = extractProcessText(userMessage);

    // GUARDRAIL: If action or process is empty, return early
    if (!action || !processName) {
        return "Cannot be answered: Intent unclear. Please specify action and process.";
    }

    const dynamicSystemPrompt = `...`;
    
    // ... rest of the logic ...
    return "Action/Process identified.";
}

// Test cases
const testCases = [
    { query: "Create an objective", expected: "Action/Process identified." },
    { query: "Search for stuff", expected: "Cannot be answered: Intent unclear. Please specify action and process." },
    { query: "What is the capital of France?", expected: "Cannot be answered: Intent unclear. Please specify action and process." }
];

async function runTests() {
    for (const tc of testCases) {
        const result = await runAgent(tc.query);
        if (result === tc.expected) {
            console.log(`PASS: ${tc.query}`);
        } else {
            console.log(`FAIL: ${tc.query}`);
            console.log(`  Expected: '${tc.expected}', Got: '${result}'`);
        }
    }
}

runTests();
