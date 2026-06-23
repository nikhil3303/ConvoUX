import fs from 'fs';
import { extractActionText, extractProcessText } from './IntentExtractor.js';

const file = process.argv[2] || 'test_cases.json';
const testCases = JSON.parse(fs.readFileSync(file, 'utf8'));"

let passed = 0;
let failed = 0;

console.log('--- Running Tests ---');
for (const tc of testCases) {
    const action = extractActionText(tc.query);
    const process = extractProcessText(tc.query);

    // If type is "error", we expect action or process to be empty or return specific error
    // Let's refine the test runner to check if action/process matches expectations based on type
    
    let actionPassed = (tc.type === 'error') ? (action === tc.expected_action) : (action === tc.expected_action);
    let processPassed = (tc.type === 'error') ? (process === tc.expected_process) : (process === tc.expected_process);

    if (actionPassed && processPassed) {
        passed++;
        console.log(`PASS: ${tc.query}`);
    } else {
        failed++;
        console.log(`FAIL: ${tc.query}`);
        console.log(`  Expected Action: '${tc.expected_action}', Got: '${action}'`);
        console.log(`  Expected Process: '${tc.expected_process}', Got: '${process}'`);
    }
}

console.log('--- Results ---');
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
