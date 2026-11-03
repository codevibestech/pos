import { defineConfig } from "@neon/config/v1";

// Postgres is included on every Neon branch. Keep existing Express auth and
// storage choices; no Auth, Data API, Functions, AI, storage or branch changes.
export default defineConfig({});
