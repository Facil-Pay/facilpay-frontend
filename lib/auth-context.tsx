"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type InactivityTimeout = "15m" | "30m" | "1h" | "4h" | "never";

export const INACTIVITY_TIMEOUT_MS: Record<InactivityTimeout, number | null> = {
  "15m": 15 * 60 * 1000,
  "30m": 30 * 60 * 1000,
  "1h": 60 * 60 * 1000,
  "4h": 4 * 60 * 60 * 1000,
  never: null,
};

const TIMEOUT_STORAGE_KEY = "dashboard.inactivityTimeout";
const ACTIVITY_CHANNEL = "dashboard.activity";
const LOCK_CHANNEL = "dashboard.lock";
const WARNING_LEAD_MS = 60 * 1000;

interface AuthContextValue {
  isAuthenticated: boolean;
  isLocked: boolean;
  showLockWarning: boolean;
  inactivityTimeout: InactivityTimeout;
  setInactivityTimeout: (timeout: InactivityTimeout) => void;
  extendSession: () => void;
  lockNow: () => void;
  unlock: () => void;
  login: () => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredTimeout(): InactivityTimeout {
  if (typeof window === "undefined") return "30m";
  const stored = window.localStorage.getItem(TIMEOUT_STORAGE_KEY);
  if (stored === "15m" || stored === "30m" || stored === "1h" || stored === "4h" || stored === "never") {
    return stored;
  }
  return "30m";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [showLockWarning, setShowLockWarning] = useState(false);
  const [inactivityTimeout, setInactivityTimeoutState] = useState<InactivityTimeout>("30m");

  const lastActivityRef = useRef<number>(Date.now());
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activityChannelRef = useRef<BroadcastChannel | null>(null);
  const lockChannelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    setInactivityTimeoutState(readStoredTimeout());
  }, []);

  const clearTimers = () => {
    if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
    if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
    warningTimerRef.current = null;
    lockTimerRef.current = null;
  };

  const broadcastLock = () => {
    lockChannelRef.current?.postMessage({ type: "lock" });
  };

  const lockNow = () => {
    clearTimers();
    setShowLockWarning(false);
    setIsLocked(true);
    broadcastLock();
  };

  const scheduleTimers = () => {
    clearTimers();
    const timeoutMs = INACTIVITY_TIMEOUT_MS[inactivityTimeout];
    if (!isAuthenticated || isLocked || timeoutMs === null) return;

    const elapsed = Date.now() - lastActivityRef.current;
    const remaining = Math.max(0, timeoutMs - elapsed);
    const warningDelay = Math.max(0, remaining - WARNING_LEAD_MS);

    warningTimerRef.current = setTimeout(() => {
      setShowLockWarning(true);
    }, warningDelay);

    lockTimerRef.current = setTimeout(() => {
      lockNow();
    }, remaining);
  };

  const recordActivity = (broadcast = true) => {
    lastActivityRef.current = Date.now();
    setShowLockWarning(false);
    if (broadcast) {
      activityChannelRef.current?.postMessage({ type: "activity", at: Date.now() });
    }
    scheduleTimers();
  };

  const extendSession = () => {
    recordActivity(true);
  };

  const setInactivityTimeout = (timeout: InactivityTimeout) => {
    setInactivityTimeoutState(timeout);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(TIMEOUT_STORAGE_KEY, timeout);
    }
    recordActivity(true);
  };

  const unlock = () => {
    setIsLocked(false);
    recordActivity(true);
  };

  const login = () => {
    setIsAuthenticated(true);
    setIsLocked(false);
    recordActivity(true);
  };

  const logout = () => {
    clearTimers();
    setIsAuthenticated(false);
    setIsLocked(false);
    setShowLockWarning(false);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (typeof BroadcastChannel !== "undefined") {
      activityChannelRef.current = new BroadcastChannel(ACTIVITY_CHANNEL);
      lockChannelRef.current = new BroadcastChannel(LOCK_CHANNEL);

      activityChannelRef.current.onmessage = () => {
        lastActivityRef.current = Date.now();
        setShowLockWarning(false);
        scheduleTimers();
      };

      lockChannelRef.current.onmessage = () => {
        clearTimers();
        setShowLockWarning(false);
        setIsLocked(true);
      };
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === TIMEOUT_STORAGE_KEY) {
        setInactivityTimeoutState(readStoredTimeout());
      }
    };

    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener("storage", handleStorage);
      activityChannelRef.current?.close();
      lockChannelRef.current?.close();
      activityChannelRef.current = null;
      lockChannelRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated || isLocked) return;

    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "touchstart",
      "scroll",
      "focus",
    ];

    let throttle: ReturnType<typeof setTimeout> | null = null;
    const onActivity = () => {
      if (throttle) return;
      throttle = setTimeout(() => {
        throttle = null;
        recordActivity(true);
      }, 1000);
    };

    events.forEach((event) => window.addEventListener(event, onActivity, { passive: true }));

    return () => {
      events.forEach((event) => window.removeEventListener(event, onActivity));
      if (throttle) clearTimeout(throttle);
    };
  }, [isAuthenticated, isLocked, inactivityTimeout]);

  useEffect(() => {
    scheduleTimers();
    return clearTimers;
  }, [isAuthenticated, isLocked, inactivityTimeout]);

  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated,
      isLocked,
      showLockWarning,
      inactivityTimeout,
      setInactivityTimeout,
      extendSession,
      lockNow,
      unlock,
      login,
      logout,
    }),
    [isAuthenticated, isLocked, showLockWarning, inactivityTimeout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
