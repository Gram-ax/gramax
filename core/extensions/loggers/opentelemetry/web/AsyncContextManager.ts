import { type Context, type ContextManager, ROOT_CONTEXT } from "@opentelemetry/api";
import { activeContext, runInContext } from "./asyncContext";

type Callback = (...args: unknown[]) => unknown;

// No context is a context too: a callback left as it is runs in whatever an async function just resumed in.
const inContext = <F>(context: unknown, callback: F): F => {
	if (typeof callback !== "function") return callback;
	const bound = function (this: unknown, ...args: unknown[]) {
		return runInContext(context, () => (callback as Callback).apply(this, args));
	};
	return bound as F;
};

const inCurrentContext = <F>(callback: F): F => inContext(activeContext(), callback);

/** What `await` does not cover: callbacks that run later than the code that scheduled them. */
const patchCallbackApis = () => {
	const { then } = Promise.prototype;
	const { setTimeout: nativeTimeout, setInterval: nativeInterval, queueMicrotask: nativeMicrotask } = globalThis;

	const contextualThen = function (this: Promise<unknown>, onFulfilled: unknown, onRejected: unknown) {
		return then.call(this, inCurrentContext(onFulfilled) as never, inCurrentContext(onRejected) as never);
	};
	Reflect.set(Promise.prototype, "then", contextualThen);
	globalThis.setTimeout = ((callback: Callback, ...rest: []) =>
		nativeTimeout(inCurrentContext(callback), ...rest)) as typeof setTimeout;
	globalThis.setInterval = ((callback: Callback, ...rest: []) =>
		nativeInterval(inCurrentContext(callback), ...rest)) as typeof setInterval;
	globalThis.queueMicrotask = (callback) => nativeMicrotask(inCurrentContext(callback));

	return () => {
		Reflect.set(Promise.prototype, "then", then);
		globalThis.setTimeout = nativeTimeout;
		globalThis.setInterval = nativeInterval;
		globalThis.queueMicrotask = nativeMicrotask;
	};
};

export class AsyncContextManager implements ContextManager {
	private _unpatch?: () => void;

	active(): Context {
		return (activeContext() as Context | undefined) ?? ROOT_CONTEXT;
	}

	with<A extends unknown[], F extends (...args: A) => ReturnType<F>>(
		context: Context,
		fn: F,
		thisArg?: ThisParameterType<F>,
		...args: A
	): ReturnType<F> {
		return runInContext(context, () => fn.apply(thisArg, args));
	}

	bind<T>(context: Context, target: T): T {
		return inContext(context, target);
	}

	enable(): this {
		this._unpatch ??= patchCallbackApis();
		return this;
	}

	disable(): this {
		this._unpatch?.();
		this._unpatch = undefined;
		return this;
	}
}
