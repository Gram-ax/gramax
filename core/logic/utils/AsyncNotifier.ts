export class AsyncNotifier {
	private _resolveNext: (() => void) | null = null;

	notify() {
		if (this._resolveNext) {
			this._resolveNext();
			this._resolveNext = null;
		}
	}

	waitNext(timeout?: number): Promise<void> {
		return new Promise((resolve) => {
			const timeoutId = timeout
				? setTimeout(() => {
						resolve();
					}, timeout)
				: undefined;
			this._resolveNext = () => {
				clearTimeout(timeoutId);
				resolve();
			};
		});
	}
}
