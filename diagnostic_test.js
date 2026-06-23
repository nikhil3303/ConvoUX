import fs from 'fs';
import { extractActionText, extractProcessText } from './IntentExtractor.js';

const testCases = JSON.parse(fs.readFileSync('test_cases_25.json', 'utf8'));

console.log('=== INTENT EXTRACTOR DIAGNOSTIC TEST ===\n');
console.log(`Running ${testCases.length} test cases...\n`);

let results = [];
let categoryStats = {};
let passedCount = 0;
let failedCount = 0;

for (const tc of testCases) {
    const action = extractActionText(tc.query);
    const process = extractProcessText(tc.query);

    const actionMatch = action === tc.expected_action;
    const processMatch = process === tc.expected_process;
    const passed = actionMatch && processMatch;

    results.push({
        id: tc.id,
        query: tc.query,
        category: tc.category,
        expected: { action: tc.expected_action, process: tc.expected_process },
        actual: { action, process },
        passed
    });

    // Category tracking
    if (!categoryStats[tc.category]) {
        categoryStats[tc.category] = { total: 0, passed: 0, failed: [] };
    }
    categoryStats[tc.category].total++;
    if (passed) {
        categoryStats[tc.category].passed++;
        passedCount++;
    } else {
        categoryStats[tc.category].failed.push(tc.id);
        failedCount++;
    }

    const status = passed ? '✓' : '✗';
    const icon = passed ? '  ' : '🔴';
    console.log(`${icon}[${tc.id.toString().padStart(2)}] ${status} ${tc.category.padEnd(30)} "${tc.query.substring(0, 40)}"`);
    
    if (!passed) {
        if (!actionMatch) console.log(`         └─ ACTION: expected "${tc.expected_action}" got "${action}"`);
        if (!processMatch) console.log(`         └─ PROCESS: expected "${tc.expected_process}" got "${process}"`);
    }
}

console.log('\n' + '='.repeat(70));
console.log('SUMMARY BY CATEGORY');
console.log('='.repeat(70));

let totalTests = 0;
let totalPassed = 0;
for (const [category, stats] of Object.entries(categoryStats).sort()) {
    const pct = ((stats.passed / stats.total) * 100).toFixed(0).padStart(3);
    const bar = '█'.repeat(stats.passed) + '░'.repeat(stats.total - stats.passed);
    console.log(`${category.padEnd(30)} ${stats.passed}/${stats.total} (${pct}%) [${bar}]`);
    totalTests += stats.total;
    totalPassed += stats.passed;
}

console.log('='.repeat(70));
const overallPct = ((totalPassed / totalTests) * 100).toFixed(1);
console.log(`OVERALL: ${totalPassed}/${totalTests} PASSED (${overallPct}%)`);
console.log('='.repeat(70));

if (failedCount > 0) {
    console.log(`\nFAILED CASES (${failedCount}):\n`);
    results.filter(r => !r.passed).forEach(r => {
        console.log(`  [${r.id}] "${r.query}"`);
        console.log(`       Expected: ${r.expected.action} | ${r.expected.process}`);
        console.log(`       Got:      ${r.actual.action} | ${r.actual.process}\n`);
    });
}

// Save results
fs.writeFileSync('test_results.json', JSON.stringify(results, null, 2));
console.log('✓ Detailed results saved to test_results.json');

