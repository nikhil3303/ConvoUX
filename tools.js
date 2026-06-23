export const TOOLS = [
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