"use client";

import React, { Suspense } from "react";
import { PlayWorkspace } from "@/components/PlayWorkspace";

export default function PlayComputerPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto h-96 rounded-xl bg-[#262421] animate-pulse" />
      }
    >
      <PlayWorkspace defaultView="bot" />
    </Suspense>
  );
}
