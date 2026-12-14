"use client";

import React, { Suspense } from "react";
import { CoachWorkspace } from "@/components/CoachWorkspace";

export default function PlayCoachPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto h-96 rounded-xl bg-[#262421] animate-pulse" />
      }
    >
      <CoachWorkspace />
    </Suspense>
  );
}
