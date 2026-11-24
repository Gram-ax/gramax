import { digitsAfterDot, orderChainAfter, roundedOrderAfter } from "@core/FileStructue/Item/ItemOrderUtils";

describe("roundedOrderAfter", () => {
	test("after 1", () => expect(roundedOrderAfter([1, 2, 3], 1)).toBe(1.5));
	test("after 1.5", () => expect(roundedOrderAfter([1, 1.5, 2, 3], 1.5)).toBe(1.8));
	test("before 1.5", () => expect(roundedOrderAfter([1, 1.5], 1)).toBe(1.3));
	test("after 2", () => expect(roundedOrderAfter([1, 2, 3], 2)).toBe(2.5));
	test("after 0.5", () => expect(roundedOrderAfter([0.2, 0.5, 0.7], 0.5)).toBe(0.6));
	test("at the start, before 1", () => expect(roundedOrderAfter([1], 0)).toBe(0.5));
	test("at the start, before 0.5", () => expect(roundedOrderAfter([0.5, 1], 0)).toBe(0.3));
	test("at the start, before 0.1, never equal to it", () => expect(roundedOrderAfter([0.1, 1], 0)).toBe(0.06));
	test("at the start, before 0.01", () => expect(roundedOrderAfter([0.01, 1], 0)).toBe(0.006));
	test("at the end, after 2", () => expect(roundedOrderAfter([1, 2], 2)).toBe(3));
	test("at the end, after 2.5", () => expect(roundedOrderAfter([1, 2.5], 2.5)).toBe(3.5));
	test("between 0 and 0.25", () => expect(roundedOrderAfter([0, 0.25], 0)).toBe(0.14));

	test("between 2.98 and 3", () => expect(roundedOrderAfter([2.98, 3], 2.98)).toBe(2.99));
});

describe("digitsAfterDot", () => {
	test("0.001", () => expect(digitsAfterDot(0.001)).toBe(3));
	test("12344321.12", () => expect(digitsAfterDot(12344321.12)).toBe(2));
	test("15", () => expect(digitsAfterDot(15)).toBe(0));
});

describe("orderChainAfter", () => {
	const ascending = (orders: number[]) => orders.every((order, i) => i === 0 || order > orders[i - 1]);

	test("three between 1 and 2 are distinct, ascending and stay between them", () => {
		const chain = orderChainAfter([1, 2], 1, 3);

		expect(chain).toHaveLength(3);
		expect(ascending(chain)).toBe(true);
		expect(chain.every((order) => order > 1 && order < 2)).toBe(true);
	});

	test("after the last sibling they ascend above it", () => {
		const chain = orderChainAfter([1, 2], 2, 3);

		expect(ascending([2, ...chain])).toBe(true);
	});

	test("thirty between 1 and 2 are distinct, ascending and stay below 2", () => {
		const chain = orderChainAfter([1, 2], 1, 30);

		expect(chain).toHaveLength(30);
		expect(ascending([1, ...chain, 2])).toBe(true);
	});

	test("thirty before 1 are distinct, ascending and stay below 1", () => {
		const chain = orderChainAfter([1, 2], 0, 30);

		expect(chain).toHaveLength(30);
		expect(ascending([0, ...chain, 1])).toBe(true);
	});

	test("three fit the narrow gap between 1.999 and 2", () => {
		const chain = orderChainAfter([1.999, 2], 1.999, 3);

		expect(chain).toHaveLength(3);
		expect(ascending([1.999, ...chain, 2])).toBe(true);
	});

	test("gives nothing when the gap cannot hold them at the ordering precision", () => {
		expect(orderChainAfter([1.999999, 2], 1.999999, 3)).toBeUndefined();
	});

	test("before the first sibling they stay below it", () => {
		const chain = orderChainAfter([1, 2], 0, 2);

		expect(ascending([...chain, 1])).toBe(true);
	});
});
