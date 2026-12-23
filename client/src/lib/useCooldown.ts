import { useEffect, useState } from 'react';

/**
 * A countdown for actions the server rate-limits (the email resend). `remaining` is the whole
 * seconds left, 0 once it is over; `start` begins a new one.
 */
export function useCooldown(seconds: number, startActive = false) {
  const [until, setUntil] = useState(() => (startActive ? Date.now() + seconds * 1000 : 0));
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (until === 0) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= until) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [until]);

  return {
    remaining: Math.max(0, Math.ceil((until - now) / 1000)),
    start: () => {
      const current = Date.now();
      setNow(current);
      setUntil(current + seconds * 1000);
    },
  };
}

/** Seconds between two confirmation emails (the hosted project's own limit, `deploy-supabase.md`). */
export const RESEND_COOLDOWN_SECONDS = 60;
