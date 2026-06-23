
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

// Normalized flat lists used for quick lookups
const ALL_ACTION_VERBS = Object.values(ACTION_DICTIONARY).flatMap(d => [...d.primary, ...d.synonyms]).map(s => s.toLowerCase());
const ALL_PROCESS_WORDS = Object.values(PROCESS_DICTIONARY).flatMap(d => [...d.primary, ...d.synonyms]).map(s => s.toLowerCase());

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

function findBestFuzzyMatch(word, dictionaryList, baseThreshold = 2) {
    const w = word.replace(/[^a-z0-9]/g, '');
    if (!w) return '';

    let bestMatch = '';
    let minDistance = Infinity;

    for (const item of dictionaryList) {
        const parts = item.split(' ');
        for (const part of parts) {
            const p = part.replace(/[^a-z0-9]/g, '');
            const distance = getEditDistance(w, p);
            if (distance < minDistance) {
                minDistance = distance;
                bestMatch = item;
            }
        }
    }

    // Dynamic threshold: allow small words to match with smaller tolerance
    const dynThreshold = Math.max(1, Math.floor(w.length * 0.35));
    const threshold = Math.max(baseThreshold, dynThreshold);

    return minDistance <= threshold ? bestMatch : '';
}

function normalizeText(txt) {
  return txt.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractActionText(userInput) {
  const lowerInput = normalizeText(userInput);

  // Exact / phrase match (prefer longer phrases first)
  const verbsSorted = ALL_ACTION_VERBS.slice().sort((a,b) => b.length - a.length);
  for (const verb of verbsSorted) {
    if (verb && lowerInput.includes(verb)) {
      for (const [action, data] of Object.entries(ACTION_DICTIONARY)) {
        const all = [...data.primary, ...data.synonyms].map(s => s.toLowerCase());
        if (all.includes(verb)) return action;
      }
    }
  }

  // Word-level fuzzy match
  const words = lowerInput.split(' ');
  for (const word of words) {
    const match = findBestFuzzyMatch(word, ALL_ACTION_VERBS, 1);
    if (match) {
      for (const [action, data] of Object.entries(ACTION_DICTIONARY)) {
        const all = [...data.primary, ...data.synonyms].map(s => s.toLowerCase());
        if (all.includes(match)) return action;
      }
    }
  }

  return '';
}

function extractProcessText(userInput) {
  const lowerInput = normalizeText(userInput);

  // Phrase-first exact match (handles multi-word processes)
  const processes = Object.entries(PROCESS_DICTIONARY);
  for (const [process, data] of processes) {
    const candidates = [...data.primary, ...data.synonyms].map(s => s.toLowerCase());
    // Prefer whole-candidate match
    for (const cand of candidates.sort((a,b) => b.length - a.length)) {
      if (cand && lowerInput.includes(cand)) return process;
    }
  }

  // Word-level exact match
  const words = lowerInput.split(' ').filter(Boolean);
  for (const word of words) {
    for (const [process, data] of processes) {
      const candidates = [...data.primary, ...data.synonyms].map(s => s.toLowerCase());
      if (candidates.includes(word)) return process;
    }
  }

  // Fuzzy fallback (lower threshold)
  for (const word of words) {
    const match = findBestFuzzyMatch(word, ALL_PROCESS_WORDS, 1);
    if (match) {
      for (const [process, data] of processes) {
        const candidates = [...data.primary, ...data.synonyms].map(s => s.toLowerCase());
        if (candidates.includes(match)) return process;
      }
    }
  }

  return '';
}

export { extractActionText, extractProcessText };
