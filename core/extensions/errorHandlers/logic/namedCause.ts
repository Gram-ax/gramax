/**
 * A cause for a failed check that nothing threw: `fn` is the deciding call, `message` what it found.
 * Pass only values the code actually had; an invented cause is worse than none.
 */
export const namedCause = (fn: string, message: string): Error => {
	const error = new Error(message);
	error.name = fn;
	return error;
};

export default namedCause;
