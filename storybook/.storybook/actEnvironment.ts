import React from "react";

type ActQueueHolder = { ReactCurrentActQueue?: { current: unknown[] | null } };

/**
 * Storybook keeps `IS_REACT_ACT_ENVIRONMENT` up for the whole story, so every Radix timer update warns "not wrapped
 * in act". The flag reads as raised only inside an `act` scope; switching it off breaks the `act` Storybook calls.
 */
export const scopeActEnvironmentToAct = () => {
	// biome-ignore lint/style/useNamingConvention: React's own export name
	const internals = (React as unknown as { __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED?: ActQueueHolder })
		.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED;
	const queue = internals?.ReactCurrentActQueue;
	// Production React has no act queue and never warns; leave the flag alone there.
	if (!queue) return;

	let requested: boolean | undefined;
	Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
		configurable: true,
		get: () => Boolean(requested) && queue.current !== null,
		set: (value: boolean | undefined) => {
			requested = value;
		},
	});
};
