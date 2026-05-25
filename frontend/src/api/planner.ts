import { api } from "./client";
import type { TaskStep } from "../types";

export async function generatePlan(payload: {
  prompt: string;
  mode?: "browser" | "computer";
}): Promise<{ name: string; description: string; steps: TaskStep[] }> {
  const { data } = await api.post("/planner/generate", payload);
  return data;
}
