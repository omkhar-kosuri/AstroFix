import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "./api";
import type { Job } from "./types";

export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    setError(undefined);
    load().then(
      (d) => live && setData(d),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, turn]);
  const reload = useCallback(() => setTurn((t) => t + 1), []);
  return { data, error, reload, setData };
}

/** Follows a processing run until it ends. */
export function useJob(id: string | undefined) {
  const [job, setJob] = useState<Job>();
  const [error, setError] = useState<string>();
  const timer = useRef(0);
  useEffect(() => {
    setJob(undefined);
    setError(undefined);
    if (!id) return;
    let live = true;
    const poll = async () => {
      try {
        const j = await api.job(id);
        if (!live) return;
        setJob(j);
        setError(undefined);
        if (j.status === "queued" || j.status === "running") timer.current = window.setTimeout(poll, 500);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    };
    poll();
    return () => {
      live = false;
      clearTimeout(timer.current);
    };
  }, [id]);
  return { job, error, setJob };
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} | AstroFix AI` : "AstroFix AI";
  }, [title]);
}
