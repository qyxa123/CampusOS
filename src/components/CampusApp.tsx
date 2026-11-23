"use client";
import { useEffect, useRef } from "react";
import { mountCampusApp } from "../client/mount.ts";

// The interaction island is shared with the dependency-free local preview.
// It owns its DOM; React owns the host node and lifecycle.
export default function CampusApp() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) return mountCampusApp(ref.current); }, []);
  return <div ref={ref} className="min-h-screen"><div className="boot">Finding your campus compass…</div></div>;
}
