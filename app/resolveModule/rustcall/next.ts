/** biome-ignore-all lint/suspicious/noExplicitAny: napi module has no typings here */
import native from "../../../apps/next/crates/next-gramax-core";
import { createNativeCall } from "./nativeCall";

export const call = createNativeCall(native);

/**
 * Reload the native `EnvFilter` to the given Gramax level (`off`|`commands`|…|`full`).
 * Not a namespaced rust command — a direct native call, like Tauri's `set_otel_level` invoke.
 */
export const setOtelLevel = (level: string): void => (native as any).set_otel_level(level);
