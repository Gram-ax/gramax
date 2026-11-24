/** biome-ignore-all lint/suspicious/noExplicitAny: napi module has no typings here */
import native from "../../../apps/docportal/crates/gramax-core-native";
import { createNativeCall } from "./nativeCall";

// The docportal build swaps this module for `./docportal` (see `replaceImportPlugin`); jest and the typecheck use it as is.
export const call = createNativeCall(native);
