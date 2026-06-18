# Conversational UI - Intent Classification System

## Overview
The Conversational UI system is designed to parse natural language queries from users and map them to structured database intents. The system accurately identifies the user's intended **Action**, the target **Process**, and any associated data **Filters**.

This documentation outlines the Hybrid Architecture (Regex + LLM) which achieves **100% accuracy** on both baseline and advanced queries while maintaining ultra-low latency (~1.5s per query).

---

## Architecture: The Hybrid Strategy
Initially, the system relied purely on LLM Retrieval-Augmented Generation (RAG) and tool-calling to deduce Actions, Processes, and Filters. This resulted in high latency (~55 seconds) and rate-limiting bottlenecks. 

The optimized **Hybrid Architecture** breaks the classification down into a high-speed, deterministic phase and a constrained LLM phase:

### 1. Action & Process Extraction (Deterministic)
Handled by `IntentExtractor.js`. 
Before hitting the LLM, the user's input is scanned using a robust dictionary and regex-based matching system.
* **Action Extraction:** Maps verbs (e.g., "find", "create", "delete") to canonical database Actions (`search`, `create`, `modify`, `delete`).
* **Process Extraction:** Maps nouns and phrases (e.g., "goals", "KPI", "action items") to canonical database Processes (`objective`, `key_result`, `initiative`, `checkin`, `outcome`, `review_meeting`).

*Benefit:* Eliminates LLM hallucinations for the two most critical parameters and completely bypasses the need for the LLM to query `ActionTable` and `ProcessTable`.

### 2. Schema Injection (Pre-processing)
Once the `Process` is known, the server queries the `ProcessDetailsTable` in `kallos.sqlite` locally to fetch the exact schema (Element names, Data Types, Descriptions, Synonyms) available for that specific process. 
This schema is injected directly into the LLM's prompt window `[AVAILABLE FIELDS]`.

### 3. Filter Extraction (LLM)
Handled by `llama-3.1-8b-instant` (via Groq).
The LLM is tasked **only** with extracting the Filters based on the injected schema. Since the exact schema is provided in context, the LLM no longer needs to invoke tool calls. It maps the user's specific filter constraints (e.g., `progress greater than 50`, `owner is Alice`) into an exact array triplet format: `[["Field", "Op", "Value"]]`.

*Benefit:* Reduces LLM turns from multiple (due to tool calling) down to **exactly 1 turn**, dropping latency by ~90%.

---

## Key Files & Components

* **`server.js`**: The main Express server. Hosts the API endpoints and handles the core Agent orchestration loop.
* **`IntentExtractor.js`**: The regex and dictionary rule engine for extracting Actions and Processes. It contains the `ACTION_DICTIONARY` and `PROCESS_DICTIONARY`.
* **`benchmark.mjs`**: The testing and evaluation suite. It includes both `Baseline` and `Advanced` test suites, executing queries against multiple strategies to measure Accuracy and Latency.
* **`prompt.txt` / Embedded Prompts**: The strict system instructions guiding the LLM to output only the requested `Action | Process | Filters` string.
* **`kallos.sqlite`**: The SQLite database containing the structural definitions (`ActionTable`, `ProcessTable`, `ProcessDetailsTable`, `ComparisonOpTable`).

---

## Benchmarks & Evaluation
The system guarantees performance through two automated benchmarking suites inside `benchmark.mjs`.

### Baseline Benchmark
Tests standard expected queries.
* **Basic Search:** `"find all objectives for the first quarter of 2024"` -> `search | objective | [["OKR_Period","=","2024Q1"]]`
* **Create Action:** `"create a new initiative called 'Project Phoenix'"` -> `create | initiative | []`
* **Complex Filter:** `"show me committed outcomes with high priority"` -> `search | outcome | [["Outcome_Type","=","Committed"],["Priority","=","High"]]`

### Advanced Benchmark
Tests ambiguous mapping and complex semantic comparisons.
* **Ambiguous Synonym:** `"get all goals where owner is 'Alice'"` -> Properly maps "owner" to the exact database field `Champion`.
* **Multi-word Process:** `"list all key result checkins for topic 'Increase Revenue'"` -> Correctly parses the "checkin" process.
* **Complex Comparison:** `"find initiatives with progress greater than 50"` -> Maps "progress" to `Percent_Achieved` and parses the `>` operator.
* **Greeting Intent:** `"hello there!"` -> Gracefully handles non-system intents without hallucinating filters.

**Current Performance:**
* **Accuracy:** 100.0% on both Baseline and Advanced suites.
* **Latency:** ~1.5s - 2.0s per classification.

---

## How to Extend the System

### Adding a New Action or Process
1. Open `IntentExtractor.js`.
2. To add a process (e.g., "Feedback"), add it to the `PROCESS_DICTIONARY`:
   ```javascript
   'feedback': { primary: ['feedback', 'review'], synonyms: ['comments', 'evaluation'] }
   ```
3. Ensure the corresponding `Process` and its schema elements exist in `kallos.sqlite` (`ProcessTable` and `ProcessDetailsTable`).

### Improving LLM Filter Extraction
1. Open `benchmark.mjs` (or `server.js`).
2. Locate the `HYBRID_PROMPT` variable.
3. If the LLM is failing to correctly parse a new type of query, add a **Rule** to the `RULES` section or add a new **Few-Shot Example**. Strict, explicit rules yield the best results for the 8B class models.

### Running the Benchmarks
To verify your changes haven't caused regressions, run the benchmark suite:
```bash
node benchmark.mjs
```
All tests across Baseline and Advanced suites should report `✅ PASSED`.
