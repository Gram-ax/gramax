import { resamplePeaks, toPeaks } from "./audioPeaks";

describe("toPeaks", () => {
	it("takes the loudest sample of each bar and scales the loudest bar to 1", () => {
		const samples = new Float32Array([0.1, -0.2, 0.05, 0.4, -0.1, 0]);
		expect(toPeaks(samples, 3)).toEqual([0.5, 1, 0.25]);
	});

	it("keeps silence flat", () => {
		expect(toPeaks(new Float32Array(4), 2)).toEqual([0, 0]);
	});

	it("rounds peaks to two decimals so they stay small in the stored draft", () => {
		expect(toPeaks([0.3, 0.9], 2)).toEqual([0.33, 1]);
	});
});

describe("resamplePeaks", () => {
	it("keeps the loudest peak of each group when there are fewer bars than peaks", () => {
		expect(resamplePeaks([0.1, 0.5, 0.3, 0.2], 2)).toEqual([0.5, 0.3]);
	});

	it("repeats peaks instead of padding with silence when there are more bars than peaks", () => {
		expect(resamplePeaks([0.2, 0.8], 4)).toEqual([0.2, 0.2, 0.8, 0.8]);
	});
});
