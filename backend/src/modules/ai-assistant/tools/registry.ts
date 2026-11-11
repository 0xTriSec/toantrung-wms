/** Dinh nghia tool GĐ1: chi search_knowledge. GĐ2 mo khung registry cho tool du lieu. */

export interface ToolDefinition {
  name: string;
  description: string;
  permissions: string[];
}

export const SEARCH_KNOWLEDGE_TOOL: ToolDefinition = {
  name: 'search_knowledge',
  description: 'Tim trong tai lieu noi bo ai/knowledge',
  permissions: ['ai:use'],
};

export const TOOL_REGISTRY: ToolDefinition[] = [SEARCH_KNOWLEDGE_TOOL];
