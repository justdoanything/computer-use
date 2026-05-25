export type CommandType =
  | "open_url"
  | "mouse_click"
  | "mouse_move"
  | "keyboard_type"
  | "keyboard_hotkey"
  | "screenshot"
  | "llm_action"
  | "shell_command"
  | "save_text"
  | "save_screenshot"
  | "wait";

export const COMMAND_TYPES: CommandType[] = [
  "open_url",
  "mouse_click",
  "mouse_move",
  "keyboard_type",
  "keyboard_hotkey",
  "screenshot",
  "llm_action",
  "shell_command",
  "save_text",
  "save_screenshot",
  "wait",
];

export interface TaskStep {
  order: number;
  description: string;
  command_type: CommandType | string;
  parameters: Record<string, unknown>;
}

export interface TaskListItem {
  id: number;
  name: string;
  description: string;
  current_version: number;
  created_at: string;
  updated_at: string;
}

export interface TaskVersionDetail {
  version: number;
  steps: TaskStep[];
  created_at: string;
}

export interface TaskDetail extends TaskListItem {
  versions: TaskVersionDetail[];
}

export interface ExecutionStep {
  order: number;
  description: string;
  command_type: string;
  parameters: Record<string, unknown>;
  status: string;
  logs: unknown[];
  result: string | null;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface ExecutionItem {
  id: number;
  task_id: number | null;
  task_name: string;
  task_version: number | null;
  mode: string;
  status: string;
  error: string | null;
  final_result: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface ExecutionDetail extends ExecutionItem {
  steps_snapshot: TaskStep[];
  steps: ExecutionStep[];
}

export interface AppConfig {
  bedrock_enabled: boolean;
}

export type StreamEventType = "step_start" | "step_done" | "done" | "ping";

export interface StreamEvent {
  type: StreamEventType;
  order?: number;
  command_type?: string;
  description?: string;
  status?: string;
  result?: string | null;
  error?: string | null;
  final_result?: string | null;
}

export interface LiveStep {
  order: number;
  command_type: string;
  description: string;
  status: "pending" | "running" | "success" | "failed" | "cancelled";
  result?: string | null;
  error?: string | null;
}
