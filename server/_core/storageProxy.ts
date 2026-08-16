import express from "express";
import fs from "node:fs";
import path from "node:path";
import { getStorageDir } from "../storage";

// Serves uploaded files from the local storage directory under /storage/*.
export function registerStorageProxy(app: express.Express) {
  const storageDir = getStorageDir();
  if (!fs.existsSync(storageDir)) {
    try {
      fs.mkdirSync(storageDir, { recursive: true });
    } catch (err) {
      console.warn("[StorageProxy] could not create storage dir:", err);
    }
  }

  const handler: express.RequestHandler = (req, res, next) => {
    const reqPath = req.params[0] || "";
    if (!reqPath) {
      res.status(400).send("Missing storage key");
      return;
    }
    // Block path traversal.
    const cleaned = reqPath.replace(/\.\.\//g, "").replace(/\\+/g, "/");
    const full = path.resolve(storageDir, cleaned);
    if (!full.startsWith(path.resolve(storageDir) + path.sep) && full !== path.resolve(storageDir)) {
      res.status(400).send("Invalid storage key");
      return;
    }
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      res.status(404).send("File not found");
      return;
    }
    // Send with long cache (immutable, files have hash suffix).
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.sendFile(full, err => {
      if (err) next(err);
    });
  };

  app.get("/storage/*", handler);
}
