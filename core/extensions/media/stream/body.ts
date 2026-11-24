export const readCapped = async (message: Request | Response, maxBytes: number): Promise<string | null> => {
	if (Number(message.headers.get("content-length")) > maxBytes) {
		await message.body?.cancel();
		return null;
	}
	if (!message.body) return "";
	const reader = message.body.getReader();
	const chunks: Uint8Array[] = [];
	let length = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		length += value.byteLength;
		if (length > maxBytes) {
			await reader.cancel();
			return null;
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(length);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(bytes);
};

export const deadline = (parent: AbortSignal, ms: number) => {
	const controller = new AbortController();
	const abort = () => controller.abort(parent.reason);
	if (parent.aborted) abort();
	else parent.addEventListener("abort", abort, { once: true });
	const timer = setTimeout(() => controller.abort(new Error("media host did not answer in time")), ms);
	return { controller, clear: () => clearTimeout(timer) };
};

export const guardIdle = (
	body: ReadableStream<Uint8Array>,
	ms: number,
	controller: AbortController,
): ReadableStream<Uint8Array> => {
	const reader = body.getReader();
	return new ReadableStream<Uint8Array>({
		async pull(stream) {
			const timer = setTimeout(() => controller.abort(new Error("media host stopped sending")), ms);
			try {
				const { done, value } = await reader.read();
				if (done) stream.close();
				else stream.enqueue(value);
			} catch (error) {
				stream.error(error);
			} finally {
				clearTimeout(timer);
			}
		},
		cancel: (reason) => reader.cancel(reason),
	});
};

export const onBodyEnd = (
	body: ReadableStream<Uint8Array>,
	onEnd: (error?: unknown) => void,
): ReadableStream<Uint8Array> => {
	const reader = body.getReader();
	let ended = false;
	const end = (error?: unknown) => {
		if (ended) return;
		ended = true;
		onEnd(error);
	};

	return new ReadableStream<Uint8Array>({
		async pull(controller) {
			try {
				const { done, value } = await reader.read();
				if (done) {
					controller.close();
					end();
					return;
				}
				controller.enqueue(value);
			} catch (error) {
				end(error);
				controller.error(error);
			}
		},
		async cancel(reason) {
			end();
			await reader.cancel(reason);
		},
	});
};
