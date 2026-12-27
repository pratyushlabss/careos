"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, errorText, hasSession, PROFILES_KEY, USE_SAMPLE } from "./api";
import type { Profile } from "./types";

const KEY = "mycareos.profile";

/** The people from the last load in this tab. */
function kept(): Profile[] {
  try {
    return JSON.parse(sessionStorage.getItem(PROFILES_KEY) ?? "[]");
  } catch {
    return [];
  }
}

interface Ctx {
  profiles: Profile[];
  profile: Profile | null;
  select: (id: string) => void;
  refresh: () => Promise<void>;
  loading: boolean;
  error: string | null;
  signedIn: boolean | null;
}

const ProfileContext = createContext<Ctx | null>(null);

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ok = await hasSession();
      setSignedIn(ok);
      if (!ok) {
        sessionStorage.removeItem(PROFILES_KEY);
        setProfiles([]);
        return;
      }
      const show = (list: Profile[]) => {
        setProfiles(list);
        const saved = localStorage.getItem(KEY);
        setCurrent(list.some((p) => p.id === saved) ? saved : (list[0]?.id ?? null));
      };
      // Show the last list at once so the page starts loading its own data, then check it.
      const last = kept();
      if (last.length) show(last);
      const list = await api.listProfiles();
      sessionStorage.setItem(PROFILES_KEY, JSON.stringify(list));
      show(list);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Loading the profile list is the one thing every app screen needs first.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const select = useCallback((id: string) => {
    localStorage.setItem(KEY, id);
    setCurrent(id);
  }, []);

  return (
    <ProfileContext.Provider
      value={{ profiles, profile: profiles.find((p) => p.id === current) ?? null, select, refresh, loading, error, signedIn }}
    >
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfile(): Ctx {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error("useProfile must be used inside ProfileProvider");
  return ctx;
}

export { USE_SAMPLE };
