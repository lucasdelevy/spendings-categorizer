import { useCallback, useState } from "react";
import { api } from "../auth/api";

export interface PluggyConnection {
  itemId: string;
  connectorId?: number;
  connectorName?: string;
  status: string;
  executionStatus?: string;
  needsReconnect: boolean;
  createdAt: string;
  updatedAt: string;
}

export function usePluggyConnections(enabled: boolean) {
  const [connections, setConnections] = useState<PluggyConnection[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setConnections([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get<{ connections: PluggyConnection[] }>("/pluggy/items");
      setConnections(res.connections ?? []);
    } catch {
      setConnections([]);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  const createToken = useCallback(async (itemId?: string) => {
    const res = await api.post<{ accessToken: string }>("/pluggy/connect-token", itemId ? { itemId } : {});
    return res.accessToken;
  }, []);

  const register = useCallback(async (itemId: string) => {
    await api.post("/pluggy/items", { itemId });
  }, []);

  const remove = useCallback(async (itemId: string) => {
    await api.delete(`/pluggy/items/${encodeURIComponent(itemId)}`);
  }, []);

  const sync = useCallback(async () => {
    return api.post<{ result: { imported: number; duplicates: number } }>("/pluggy/sync", {
      manualUpdate: true,
    });
  }, []);

  return { connections, loading, refresh, createToken, register, remove, sync };
}
