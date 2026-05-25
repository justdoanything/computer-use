import { api } from "./client";
import type { ExecutionDetail, ExecutionItem, StreamEvent, TaskStep } from "../types";

export interface RunPayload {
  name: string;
  task_id?: number | null;
  task_version?: number | null;
  steps: TaskStep[];
  mode?: "browser" | "computer";
  visible?: boolean;
  window_width?: number;
  window_height?: number;
  window_position?: string;
}

/** Start an execution; returns the new execution_id immediately. */
export async function startExecution(payload: RunPayload): Promise<number> {
  const { data } = await api.post<{ execution_id: number }>("/executions/run", payload);
  return data.execution_id;
}

/** Subscribe to live step events for a running (or already-finished) execution. */
export function streamExecution(
  executionId: number,
  onEvent: (ev: StreamEvent) => void,
  onDone: () => void,
): () => void {
  const base = api.defaults.baseURL ?? "http://localhost:8000/api";
  const es = new EventSource(`${base}/executions/${executionId}/stream`);

  es.onmessage = (msg) => {
    const ev: StreamEvent = JSON.parse(msg.data);
    onEvent(ev);
    if (ev.type === "done") {
      es.close();
      onDone();
    }
  };

  es.onerror = () => {
    es.close();
    onDone();
  };

  return () => es.close();
}

export async function cancelExecution(id: number): Promise<void> {
  await api.post(`/executions/${id}/cancel`);
}

export async function listExecutions(): Promise<ExecutionItem[]> {
  const { data } = await api.get<ExecutionItem[]>("/executions");
  return data;
}

export async function getExecution(id: number): Promise<ExecutionDetail> {
  const { data } = await api.get<ExecutionDetail>(`/executions/${id}`);
  return data;
}
