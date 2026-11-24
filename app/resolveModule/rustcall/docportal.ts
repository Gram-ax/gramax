import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { createNativeCall, type NativeModule } from "./nativeCall";

const crateDir = resolve(process.cwd(), "crates/gramax-core-native");
// `build/server.ts` copies the built module next to the bundle: a deployed `dist` has no `crates/` beside it.
const builtModule = resolve(process.cwd(), "dist/gramax-core.node");

// Bun workers cannot load Node-API modules via ESM `import`.
const require = createRequire(import.meta.url);
const native: { default: NativeModule } = existsSync(crateDir) ? require(crateDir) : { default: require(builtModule) };

export const call = createNativeCall(native.default);

/**
 * Reload the native `EnvFilter` to the given Gramax level (`off`|`commands`|…|`full`).
 * Not a namespaced rust command — a direct native call, like Tauri's `set_otel_level` invoke.
 */
// biome-ignore lint/suspicious/noExplicitAny: napi module has no typings here
export const setOtelLevel = (level: string): void => (native.default as any).set_otel_level(level);
