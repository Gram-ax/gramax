export const plain = (status: number, headers: Record<string, string> = {}) =>
	new Response(null, { status, headers: { "Cache-Control": "no-store", ...headers } });

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
	});
