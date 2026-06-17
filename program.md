# autoresearch: Intent Classification Accuracy

This is an autonomous experiment to optimize LLM intent classification accuracy, reduce hallucinations, and ensure robust keyword mapping.

## Setup

To set up a new experiment:

1. **Agree on a run tag**: Propose a tag (e.g. `intent-v1`).
2. **Read the in-scope files**:
   - `ConverstationalUI/server.js` — The primary agent logic and tool-calling implementation.
   - `ConverstationalUI/benchmark.mjs` — The evaluation harness and baseline strategies.
   - `ConverstationalUI/kallos.sqlite` — The source of truth for actions, processes, and keywords.
3. **Verify Benchmark**: Run `node benchmark.mjs` in the `ConverstationalUI` folder to establish the baseline accuracy.
4. **Initialize results.tsv**: Track `commit`, `accuracy`, `latency`, `status`, and `description`.

## Experimentation

The goal is to achieve **100% classification accuracy** on the benchmark while minimizing hallucinations (invented keywords or fields).

**What you CAN do:**
- **Modify `server.js`**: Optimize the `SYSTEM_PROMPT`, refine tool-calling logic, or improve error handling.
- **Modify `benchmark.mjs`**: Implement new strategies (GraphRAG, Knowledge Graphs) and compare them against the baseline.
- **Tweak Prompting**: Experiment with Chain-of-Thought, few-shot examples, or strict structural constraints to prevent hallucination.
- **Refine Mapping**: Improve how user input is mapped to database keywords (synonym logic, semantic search, etc.).

**What you CANNOT do:**
- **Modify the Test Suite**: You cannot change the `testSuite` in `benchmark.mjs`. Accuracy must be earned on the existing ground truth.
- **Hardcode Answers**: Do not hardcode specific test cases into the prompt or logic. The solution must be generalized.

**The Metric**: The primary metric is **Accuracy %** from `benchmark.mjs`. Secondary metrics are **Latency (seconds)** and **Hallucination Rate** (qualitative assessment of tool calls vs ground truth).

## The Experiment Loop

LOOP FOREVER:

1. **Analyze Failures**: Run the current benchmark and identify which test cases are failing. Look for:
   - **Hallucinations**: LLM using field names not in the database.
   - **Mapping Errors**: LLM failing to map a synonym to a valid keyword.
   - **Structural Errors**: LLM outputting prose or incorrect formats.
2. **Formulate Hypothesis**: e.g., "Adding a 'Strict Keyword Check' step before outputting will reduce hallucinations."
3. **Modify Code**: Apply your change to `server.js` or a new strategy in `benchmark.mjs`.
4. **Run Benchmark**: `node benchmark.mjs > run.log 2>&1`
5. **Evaluate**: Extract the accuracy and compare to the previous best.
6. **Log Results**: Record in `results.tsv`.
7. **Advance/Reset**: If accuracy improves (or latency drops with equal accuracy), keep the change. Otherwise, reset.

## Hallucination & Accuracy Guidelines

- **Strict Tool Adherence**: The LLM must be "blind" to keywords until it calls the tool. Any value not in the tool result is a hallucination.
- **Semantic Mapping**: If the user says "get", the LLM must use the tool results to map it to "search" if "search" is the canonical action.
- **Constraint Enforcement**: The `SYSTEM_PROMPT` should explicitly forbid "inventing" values and require specific formatting.

**NEVER STOP**: Continue iterating on prompts, strategies, and retrieval logic until perfect accuracy is achieved or the human stops you.
