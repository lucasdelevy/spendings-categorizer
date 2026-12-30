import { useCallback, useState } from "react";
import { api } from "../auth/api";

export interface PluggyConnection {
  itemId: string;
  connectorId?: number;
  connectorName?: string;
  status: string;
  needsReconnect: boolean;
}

export function usePluggyConnections() {
  const [connections, setConnections] = useState<PluggyConnection[]>([]);

  const refresh = useCallback(async () => {
    try {
      const res = await api.get<{ connections: PluggyConnection[] }>("/pluggy/items");
      setConnections(res.connections ?? []);
    } catch {
      setConnections([]);
    }
  }, []);

  return { connections, refresh };
}

export async function createPluggyToken(itemId?: string): Promise<string> {
  const res = await api.post<{ accessToken: string }>(
    "/pluggy/connect-token",
    itemId ? { itemId } : {},
  );
  return res.accessToken;
}

export async function registerPluggyItem(itemId: string): Promise<void> {
  await api.post("/pluggy/items", { itemId });
}

export async function deletePluggyItem(itemId: string): Promise<void> {
  await api.delete(`/pluggy/items/${encodeURIComponent(itemId)}`);
}

export async function syncPluggy(): Promise<void> {
  await api.post("/pluggy/sync", { manualUpdate: true });
}
