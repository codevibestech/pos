// Metro, configured for this pnpm workspace.
//
// Without this, `import { calcInvoice } from "@pos/domain"` fails at bundle
// time: Metro only watches the app folder, so it never sees packages/domain.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// expo-sqlite's web worker imports its shipped WebAssembly asset.
if (!config.resolver.assetExts.includes("wasm")) config.resolver.assetExts.push("wasm");

// Watch the whole workspace, so editing packages/domain hot-reloads the app.
config.watchFolders = [workspaceRoot];

// Look in the app's node_modules first, then the workspace root.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

// Note: hierarchical lookup stays ENABLED (Metro's default).
// Guides written for npm/yarn workspaces tell you to disable it, because those
// hoist everything to one flat node_modules. pnpm does the opposite — a
// package's own dependencies live beside it under .pnpm/ — so Metro has to be
// able to walk up from a resolving file to find them. Disabling it here breaks
// expo's own transitive imports with "Unable to resolve module
// expo-modules-core".

module.exports = config;
