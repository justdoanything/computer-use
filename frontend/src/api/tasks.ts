import { api } from "./client";
import type { TaskDetail, TaskListItem, TaskStep } from "../types";

export async function listTasks(): Promise<TaskListItem[]> {
  const { data } = await api.get<TaskListItem[]>("/tasks");
  return data;
}

export async function getTask(id: number): Promise<TaskDetail> {
  const { data } = await api.get<TaskDetail>(`/tasks/${id}`);
  return data;
}

export async function createTask(payload: {
  name: string;
  description: string;
  steps: TaskStep[];
}): Promise<TaskDetail> {
  const { data } = await api.post<TaskDetail>("/tasks", payload);
  return data;
}

export async function updateTask(
  id: number,
  payload: { name?: string; description?: string; steps?: TaskStep[] }
): Promise<TaskDetail> {
  const { data } = await api.put<TaskDetail>(`/tasks/${id}`, payload);
  return data;
}

export async function deleteTask(id: number): Promise<void> {
  await api.delete(`/tasks/${id}`);
}
