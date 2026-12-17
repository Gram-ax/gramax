import { getExecutingEnvironment } from "@app/resolveModule/env";

export type RustCallOptions = {
	onProgress?: (progress: unknown) => void;
	expectedNotFound?: boolean;
};
// biome-ignore lint/suspicious/noExplicitAny: args vary per backend
export type RustCallFn = <O>(command: string, args?: any, opts?: RustCallOptions) => Promise<O>;
export { type Namespace, parseCommand } from "./parseCommand";

let init: Promise<void> | null = null;
let call: RustCallFn = null;

export const initRustCall = async (): Promise<void> => {
	if (init) return init;

	init = (async () => {
		const env = getExecutingEnvironment();

		switch (env) {
			case "web": {
				const { callWasm } = await import("./wasm");
				call = callWasm;
				break;
			}

			case "tauri": {
				const { call: tauriCall } = await import("./tauri");
				call = tauriCall;
				break;
			}

			case "static": {
				const { staticCall } = await import("./static");
				call = staticCall;
				break;
			}

			case "cli": {
				const { cliCall } = await import("./cli");
				call = cliCall;
				break;
			}

			case "docportal": {
				const { call: docportalCall } = await import("./native");
				call = docportalCall;
				break;
			}

			default:
				throw new Error(`unsupported env: ${env}`);
		}
	})();

	return init;
};

// biome-ignore lint/suspicious/noExplicitAny: args vary per backend
const rustCall = async <O>(command: string, args?: any, opts?: RustCallOptions): Promise<O> => {
	await initRustCall();
	return call<O>(command, args, opts);
};

export default rustCall;
