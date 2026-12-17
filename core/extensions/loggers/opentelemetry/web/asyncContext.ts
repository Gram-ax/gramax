/**
 * The tracing context of the running code. A native `await` cannot be intercepted, so
 * `scripts/plugins/asyncContextPlugin.ts` makes every async function remember the context it started in
 * and put it back after each `await`. No dependencies: this module is imported by every async file.
 */
let current: unknown;
let leaveQueued = false;

// Taken before `AsyncContextManager` patches it: the patched one would restore the context this has to clear.
const scheduleLeave = queueMicrotask;

const leave = () => {
	current = undefined;
	leaveQueued = false;
};

/** Code that resumes here owns the context until the microtask queue moves on to code that knows nothing of it. */
const resumeIn = (context: unknown) => {
	current = context;
	if (leaveQueued || context === undefined) return;
	leaveQueued = true;
	scheduleLeave(leave);
};

export const activeContext = (): unknown => current;

export const runInContext = <T>(context: unknown, run: () => T): T => {
	const previous = current;
	current = context;
	try {
		return run();
	} finally {
		current = previous;
	}
};

export const rememberContext = activeContext;

export const restoreContext = <T>(value: T, context: unknown): T => {
	resumeIn(context);
	return value;
};
