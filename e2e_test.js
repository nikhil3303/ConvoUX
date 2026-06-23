import fs from 'fs';
import fetch from 'node-fetch';

const API_BASE = process.env.API_BASE || 'http://localhost:3000';
const testCases = JSON.parse(fs.readFileSync('test_cases_25.json', 'utf8'));

console.log('=== END-TO-END API TEST ===\n');
console.log(`Target: ${API_BASE}`);
console.log(`Running ${testCases.length} test cases...\n`);

let results = [];
let passCount = 0;
let failCount = 0;
let totalLatency = 0;

async function runTests() {
    for (const tc of testCases) {
        try {
            const response = await fetch(`${API_BASE}/api/input`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: tc.query })
            });

            if (!response.ok) {
                console.log(`❌ [${tc.id}] HTTP ${response.status}: "${tc.query}"`);
                failCount++;
                continue;
            }

            const data = await response.json();
            const { output, latency_ms } = data;
            totalLatency += latency_ms || 0;

            // Parse output: action | process | filters
            const parts = output.split(' | ');
            if (parts.length !== 3) {
                console.log(`⚠️  [${tc.id}] Malformed output: "${output}"`);
                failCount++;
                continue;
            }

            const [outAction, outProcess, filterStr] = parts;
            const actionMatch = outAction.trim() === tc.expected_action;
            const processMatch = outProcess.trim() === tc.expected_process;
            const passed = actionMatch && processMatch;

            if (passed) {
                passCount++;
                console.log(`✓ [${tc.id}] ${(latency_ms || 0).toString().padStart(4)}ms "${tc.query.substring(0, 45)}"`);
            } else {
                failCount++;
                console.log(`✗ [${tc.id}] Expected: ${tc.expected_action}|${tc.expected_process} Got: ${outAction}|${outProcess}`);
            }

            results.push({
                id: tc.id,
                query: tc.query,
                expected: { action: tc.expected_action, process: tc.expected_process },
                actual: { action: outAction.trim(), process: outProcess.trim() },
                passed,
                latency_ms,
                output
            });

        } catch (error) {
            console.log(`❌ [${tc.id}] Error: ${error.message}`);
            failCount++;
        }
    }

    console.log('\n' + '='.repeat(70));
    const pct = ((passCount / testCases.length) * 100).toFixed(1);
    const avgLatency = (totalLatency / testCases.length).toFixed(0);
    console.log(`RESULTS: ${passCount}/${testCases.length} passed (${pct}%)`);
    console.log(`Avg Latency: ${avgLatency}ms`);
    console.log('='.repeat(70));

    fs.writeFileSync('e2e_test_results.json', JSON.stringify(results, null, 2));
    console.log('✓ Results saved to e2e_test_results.json');
}

runTests().catch(console.error);
