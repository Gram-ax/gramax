import { constants } from "node:os";

export type FlockOutcome = "acquired" | "busy" | "failed";

const { EAGAIN, EINTR, EWOULDBLOCK } = constants.errno;

/** `errno` is 0 when `flock` succeeded. Only a lock someone holds, or an interrupted call, is worth waiting for. */
export const flockOutcome = (errno: number): FlockOutcome => {
	if (errno === 0) return "acquired";
	return errno === EWOULDBLOCK || errno === EAGAIN || errno === EINTR ? "busy" : "failed";
};

export const errnoName = (errno: number): string =>
	Object.entries(constants.errno).find(([, value]) => value === errno)?.[0] ?? `errno ${errno}`;
