import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Project } from '../db/schema';
import { getSetting, setSetting } from '../db/repo';
import { uid } from './id';

/** A saved assistant persona: replaces the built-in behaviour lines of the system prompt. Tool/functionality instructions are always added on top. */
export interface AgentPreset {
  id: string;
  name: string;
  prompt: string;
  createdAt: number;
}

const KEY = 'agentPresets';

export async function listAgentPresets(): Promise<AgentPreset[]> {
  return (await getSetting<AgentPreset[]>(KEY)) ?? [];
}

export function useAgentPresets(): AgentPreset[] {
  return useLiveQuery(async () => (await db.settings.get(KEY))?.value as AgentPreset[] | undefined, []) ?? [];
}

export async function saveAgentPreset(p: Omit<AgentPreset, 'id' | 'createdAt'>): Promise<AgentPreset> {
  const preset = { ...p, id: uid(), createdAt: Date.now() };
  await setSetting(KEY, [...(await listAgentPresets()), preset]);
  return preset;
}

export async function updateAgentPreset(id: string, patch: Partial<Pick<AgentPreset, 'name' | 'prompt'>>): Promise<void> {
  await setSetting(
    KEY,
    (await listAgentPresets()).map((s) => (s.id === id ? { ...s, ...patch } : s)),
  );
}

export async function deleteAgentPreset(id: string): Promise<void> {
  await setSetting(KEY, (await listAgentPresets()).filter((s) => s.id !== id));
}

/** The preset active in this project, if any. */
export async function activeAgentPreset(project: Project): Promise<AgentPreset | undefined> {
  const id = project.defaults.agentPresetId;
  return id ? (await listAgentPresets()).find((p) => p.id === id) : undefined;
}
