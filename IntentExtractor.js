
const ACTION_DICTIONARY = {
  'create': { primary: ['create', 'add'], synonyms: ['enter', 'input', 'register', 'insert', 'submit', 'append', 'post', 'start', 'make', 'new', 'generate', 'construct', 'build', 'establish', 'develop', 'draft'] },
  'modify': { primary: ['modify', 'update'], synonyms: ['edit', 'revise', 'alter', 'amend', 'adjust', 'correct', 'change', 'fix', 'refine'] },
  'search': { primary: ['search for', 'search'], synonyms: ['find', 'locate', 'view', 'browse', 'display', 'show', 'list', 'check', 'inspect', 'open', 'access', 'retrieve', 'get', 'load', 'query', 'fetch'] },
  'delete': { primary: ['delete record', 'delete'], synonyms: ['remove', 'discard', 'erase', 'purge', 'destroy', 'eliminate', 'clear', 'drop', 'cancel', 'void', 'revoke', 'obliterate'] },
  'greeting': { primary: ['hello', 'hi', 'hey', 'greetings', 'morning', 'afternoon', 'evening'], synonyms: [] }
};

const PROCESS_DICTIONARY = {
  'objective': { primary: ['objective'], synonyms: ['goal', 'goals'] },
  'key_result': { primary: ['key result', 'key_result', 'key', 'result'], synonyms: ['KPI', 'KPIs'] },
  'initiative': { primary: ['initiative', 'initiatives'], synonyms: ['action item', 'action items', 'task', 'tasks', 'project', 'projects'] },
  'review_meeting': { primary: ['review meeting', 'review_meeting', 'meeting'], synonyms: ['session'] },
  'checkin': { primary: ['key result checkin', 'key result check in', 'checkin', 'check-in'], synonyms: [] },
  'outcome': { primary: ['outcome', 'outcomes'], synonyms: [] }
};

const ALL_ACTION_VERBS = Object.values(ACTION_DICTIONARY).flatMap(d => [...d.primary, ...d.synonyms]);

function extractActionText(userInput) {
  const lowerInput = userInput.toLowerCase();
  
  let earliestPosition = -1;
  let foundVerb = '';
  for (const verb of ALL_ACTION_VERBS) {
    const position = lowerInput.indexOf(verb);
    if (position !== -1) {
      if (earliestPosition === -1 || position < earliestPosition) {
        earliestPosition = position;
        foundVerb = verb;
      }
    }
  }
  
  if (foundVerb) {
    // Map to canonical action
    for (const [action, data] of Object.entries(ACTION_DICTIONARY)) {
      if (data.primary.includes(foundVerb) || data.synonyms.includes(foundVerb)) {
        return action;
      }
    }
    return foundVerb;
  }
  
  const intentPhrases = ['i want to', 'i need to', 'i would like to', 'i wish to', 'i intend to', 
                         "i'm looking to", "i'm trying to", 'i am preparing to', 'i am planning to',
                         'i am aiming to', 'i am hoping to', 'i feel ready to',
                         'how do i', 'how can i', 'show me how to', 'how to'];
  
  for (const phrase of intentPhrases) {
    if (lowerInput.includes(phrase)) {
      const afterIntent = lowerInput.split(phrase)[1]?.trim();
      if (afterIntent) {
        const words = afterIntent.split(/\s+/);
        for (const word of words) {
            // Map to canonical action
            for (const [action, data] of Object.entries(ACTION_DICTIONARY)) {
                if (data.primary.includes(word) || data.synonyms.includes(word)) {
                    return action;
                }
            }
        }
      }
    }
  }
  
  return '';
}

function extractProcessText(userInput) {
  const lowerInput = userInput.toLowerCase();
  let earliestPosition = -1;
  let foundVerb = '';
  
  for (const verb of ALL_ACTION_VERBS) {
    const position = lowerInput.indexOf(verb);
    if (position !== -1) {
      if (earliestPosition === -1 || position < earliestPosition) {
        earliestPosition = position;
        foundVerb = verb;
      }
    }
  }
  
  let searchText = '';
  if (earliestPosition >= 0) {
    searchText = userInput.substring(earliestPosition + foundVerb.length).trim();
  } else {
    const intentPhrases = ['i want to', 'i need to', 'i would like to', 'i wish to', 'i intend to', 
                           "i'm looking to", "i'm trying to", 'i am preparing to', 'i am planning to',
                           'i am aiming to', 'i am hoping to', 'i feel ready to',
                           'how do i', 'how can i', 'show me how', 'how to'];
    
    for (const phrase of intentPhrases) {
      const phraseIndex = lowerInput.indexOf(phrase);
      if (phraseIndex !== -1) {
        searchText = lowerInput.substring(phraseIndex + phrase.length).trim();
        break;
      }
    }
  }

  if (searchText) {
    const lowerSearch = searchText.toLowerCase();
    
    // Check multi-word processes first (longest first)
    const multiWordProcesses = [
        { key: 'checkin', phrases: ['key result checkin', 'key result check in'] },
        { key: 'review_meeting', phrases: ['review meeting', 'review_meeting'] },
        { key: 'key_result', phrases: ['key result', 'key_result'] }
    ];

    for (const mw of multiWordProcesses) {
        for (const phrase of mw.phrases) {
            if (lowerSearch.includes(phrase)) {
                return mw.key;
            }
        }
    }
    
    const words = lowerSearch.split(/\s+/).filter(w => w.length > 0);
    
    for (const word of words) {
        for (const [process, data] of Object.entries(PROCESS_DICTIONARY)) {
            if (data.primary.includes(word) || data.synonyms.includes(word)) {
                return process;
            }
        }
    }
  }
  
  return '';
}

export { extractActionText, extractProcessText };
