import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef, useState } from "react";
import { blockProfile, readBlockedProfiles } from "./leaderboardSafety";
export function useBlockedProfiles() {
  const [ids, setIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    setReady(false); setFailed(false);
    readBlockedProfiles(AsyncStorage).then(value => {
      if (active) { setIds(value); setReady(true); }
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);
  return { ids, ready, failed, retry: () => setAttempt(n => n + 1), block: async (id: string) => {
    if (busy.current || !ready) throw new Error("Please wait and retry.");
    busy.current = true;
    try { setIds(await blockProfile(AsyncStorage, id)); }
    finally { busy.current = false; }
  } };
}
