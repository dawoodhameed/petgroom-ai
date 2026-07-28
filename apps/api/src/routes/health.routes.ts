import { Router, type Router as RouterType } from "express";
import { getConnectionState, isConnected } from "@petgroom/db";

export const healthRouter: RouterType = Router();

healthRouter.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

healthRouter.get("/health/db", (_req, res) => {
  res.status(isConnected() ? 200 : 503).json({ status: getConnectionState() });
});
