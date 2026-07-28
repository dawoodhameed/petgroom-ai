import mongoose from "mongoose";
import { createLogger } from "@petgroom/shared";

const log = createLogger({ toolName: "database.connection" });

let connectPromise: Promise<typeof mongoose> | undefined;

/**
 * Idempotent connect — safe to call from every process entrypoint (the
 * Express app, each Trigger.dev task, seed scripts) without worrying about
 * duplicate connections; mongoose itself also queues operations until the
 * connection is ready, but we still want one explicit, awaited connect at
 * boot so failures surface immediately instead of on the first query.
 */
export function connectToDatabase(mongodbUri: string): Promise<typeof mongoose> {
  if (!connectPromise) {
    connectPromise = mongoose
      .connect(mongodbUri, {
        serverSelectionTimeoutMS: 10_000,
      })
      .then((conn) => {
        log.info("connected to MongoDB");
        return conn;
      })
      .catch((err) => {
        connectPromise = undefined;
        log.error({ err }, "failed to connect to MongoDB");
        throw err;
      });
  }
  return connectPromise;
}

export async function disconnectFromDatabase(): Promise<void> {
  await mongoose.disconnect();
  connectPromise = undefined;
  log.info("disconnected from MongoDB");
}

export type DatabaseConnectionState = "disconnected" | "connected" | "connecting" | "disconnecting" | "unknown";

/**
 * Callers outside this package (apps/api's health check) should never import
 * `mongoose` directly just to read connection state — it's not their own
 * declared dependency, and reaching past a package's public API to poke at
 * its internals is exactly what the Repository/DB-layer boundary exists to
 * prevent. This is the one sanctioned way to ask "is the DB up?".
 */
export function getConnectionState(): DatabaseConnectionState {
  const state = mongoose.ConnectionStates[mongoose.connection.readyState];
  return (state as DatabaseConnectionState) ?? "unknown";
}

export function isConnected(): boolean {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
