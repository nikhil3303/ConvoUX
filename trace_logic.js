// Manual trace of IntentExtractor logic for key test cases
// Run with: node trace_logic.js

const ACTION_DICTIONARY = {
  'create': { primary: ['create', 'add'], synonyms: ['enter', 'register', 'insert', 'submit', 'append', 'post', 'generate', 'construct', 'build', 'establish', 'develop', 'draft'] },
  'modify': { primary: ['modify', 'update'], synonyms: ['edit', 'revise', 'alter', 'amend', 'adjust', 'correct', 'change', 'fix', 'refine'] },
  'search': { primary: ['search for', 'search'], synonyms: ['find', 'locate', 'browse', 'display', 'show', 'list', 'inspect', 'access', 'retrieve', 'query', 'fetch', 'view'] },
  'delete': { primary: ['delete record', 'delete'], synonyms: ['remove', 'discard', 'erase', 'purge', 'destroy', 'eliminate', 'clear', 'drop', 'cancel', 'void', 'revoke'] }
};

const PROCESS_DICTIONARY = {
  'objective': { primary: ['objective', 'objectives'], synonyms: ['goal', 'goals'] },
  'key_result': { primary: ['key result', 'key results', 'key_result', 'key_results', 'key', 'result', 'results'], synonyms: ['kpi', 'kpis'] },
  'initiative': { primary: ['initiative', 'initiatives'], synonyms: ['action item', 'action items', 'task', 'tasks', 'project', 'projects'] },
  'review_meeting': { primary: ['review meeting', 'review meetings', 'review_meeting', 'meeting', 'meetings'], synonyms: ['session'] },
  'checkin': { primary: ['key result checkin', 'key result check in', 'checkin', 'check-in'], synonyms: [] },
  'outcome': { primary: ['outcome', 'outcomes'], synonyms: [] }
};

function normalizeText(txt) {
  return txt.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function getEditDistance(a, b) {
    if(a.length === 0) return b.length;
    if(b.length === 0) return a.length;
    let tmp;
    if(a.length > b.length){ tmp = a; a = b; b = tmp; }
    let row = Array(a.length + 1);
    for(let i = 0; i <= a.length; i++){ row[i] = i; }
    for(let i = 1; i <= b.length; i++){
        let prev = i;
        for(let j = 1; j <= a.length; j++){
            let val;
            if(b.charAt(i-1) === a.charAt(j-1)){ val = row[j-1]; }
            else{ val = Math.min(row[j-1] + 1, prev + 1, row[j] + 1); }
            row[j-1] = prev;
            prev = val;
        }
        row[a.length] = prev;
    }
    return row[a.length];
}

// Test cases
const testCases = [
  { query: "Create an objective", expected: { action: "create", process: "objective" } },
  { query: "Searhc for outcomes", expected: { action: "search", process: "outcome" } },
  { query: "Search for stuff", expected: { action: "search", process: "" } },
  { query: "Create a new initative", expected: { action: "create", process: "initiative" } },
  { query: "Browse initiatives", expected: { action: "search", process: "initiative" } },
];

console.log('=== INTENT EXTRACTOR LOGIC TRACE ===\n');

for (const tc of testCases) {
    const normalized = normalizeText(tc.query);
    console.log(`\nQuery: "${tc.query}"`);
    console.log(`Normalized: "${normalized}"`);
    console.log(`Expected: ${tc.expected.action} | ${tc.expected.process}`);
    
    // Action trace
    console.log(`\n  ACTION EXTRACTION:`);
    const allVerbs = Object.values(ACTION_DICTIONARY).flatMap(d => [...d.primary, ...d.synonyms]).map(s => s.toLowerCase());
    const verbsSorted = allVerbs.slice().sort((a,b) => b.length - a.length);
    let actionMatch = null;
    
    for (const verb of verbsSorted) {
        if (verb && normalized.includes(verb)) {
            for (const [action, data] of Object.entries(ACTION_DICTIONARY)) {
                const all = [...data.primary, ...data.synonyms].map(s => s.toLowerCase());
                if (all.includes(verb)) {
                    console.log(`    ✓ Exact match: "${verb}" → action="${action}"`);
                    actionMatch = action;
                    break;
                }
            }
            if (actionMatch) break;
        }
    }
    
    if (!actionMatch) {
        console.log(`    No exact match, trying fuzzy...`);
        const words = normalized.split(' ');
        for (const word of words) {
            const w = word.replace(/[^a-z0-9]/g, '');
            if (w.length >= 2) {
                let bestDist = Infinity;
                let bestMatch = null;
                for (const verb of allVerbs) {
                    const v = verb.replace(/[^a-z0-9]/g, '');
                    const dist = getEditDistance(w, v);
                    if (dist < bestDist) {
                        bestDist = dist;
                        bestMatch = verb;
                    }
                }
                const threshold = Math.max(2, Math.floor(w.length * 0.35));
                if (bestDist <= threshold) {
                    for (const [action, data] of Object.entries(ACTION_DICTIONARY)) {
                        const all = [...data.primary, ...data.synonyms].map(s => s.toLowerCase());
                        if (all.includes(bestMatch)) {
                            console.log(`    ✓ Fuzzy match: "${word}" (dist=${bestDist}, threshold=${threshold}) → action="${action}"`);
                            actionMatch = action;
                            break;
                        }
                    }
                    if (actionMatch) break;
                }
            }
        }
    }
    
    console.log(`  Result: ${actionMatch || "NOT FOUND"}`);
    
    // Process trace
    console.log(`\n  PROCESS EXTRACTION:`);
    const allProcesses = Object.values(PROCESS_DICTIONARY).flatMap(d => [...d.primary, ...d.synonyms]).map(s => s.toLowerCase());
    let processMatch = null;
    
    const processes = Object.entries(PROCESS_DICTIONARY);
    for (const [process, data] of processes) {
        const candidates = [...data.primary, ...data.synonyms].map(s => s.toLowerCase());
        for (const cand of candidates.sort((a,b) => b.length - a.length)) {
            if (cand && normalized.includes(cand)) {
                console.log(`    ✓ Exact match: "${cand}" → process="${process}"`);
                processMatch = process;
                break;
            }
        }
        if (processMatch) break;
    }
    
    console.log(`  Result: ${processMatch || "NOT FOUND"}`);
    console.log(`\n  Output: ${actionMatch || "?"} | ${processMatch || ""}`);
    console.log(`  ✓ PASS` + (actionMatch === tc.expected.action && processMatch === tc.expected.process ? '' : ' ❌ MISMATCH'));
}
