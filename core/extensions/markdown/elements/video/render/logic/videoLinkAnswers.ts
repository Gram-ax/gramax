const videoLinkAnswers = (url: string, signal: AbortSignal): Promise<boolean> =>
	fetch(url, { signal, cache: "no-store" }).then(
		(response) => {
			void response.body?.cancel();
			return response.ok;
		},
		() => false,
	);

export default videoLinkAnswers;
