import { constants } from "node:os";
import { flockOutcome } from "./flockOutcome";

const { errno } = constants;

describe("flockOutcome", () => {
	test("a successful flock acquires the lock", () => {
		expect(flockOutcome(0)).toBe("acquired");
	});

	test("a lock someone else holds is busy", () => {
		expect(flockOutcome(errno.EWOULDBLOCK)).toBe("busy");
		expect(flockOutcome(errno.EAGAIN)).toBe("busy");
	});

	test("an interrupted call is worth another try", () => {
		expect(flockOutcome(errno.EINTR)).toBe("busy");
	});

	test("a file system without flock is a failure, not a holder", () => {
		expect(flockOutcome(errno.ENOLCK)).toBe("failed");
		expect(flockOutcome(errno.ENOTSUP)).toBe("failed");
		expect(flockOutcome(errno.EOPNOTSUPP)).toBe("failed");
		expect(flockOutcome(errno.EINVAL)).toBe("failed");
		expect(flockOutcome(errno.EBADF)).toBe("failed");
	});
});
