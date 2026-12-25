import type { NextConfig } from "next";

export default {
  // Otherwise every `next dev`, so every e2e run, writes an AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
} satisfies NextConfig;
