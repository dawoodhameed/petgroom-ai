import { defineConfig } from "@trigger.dev/sdk";

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_ID ?? "<project ref>",
  dirs: ["."],
  // Voice confirmation calls + the full booking chain can legitimately run for several minutes;
  // no task in this project should ever run away indefinitely, so cap at 10 minutes by default.
  maxDuration: 600,
  retries: {
    enabledInDev: true,
    default: {
      maxAttempts: 3,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 30_000,
      factor: 2,
      randomize: true,
    },
  },
});
