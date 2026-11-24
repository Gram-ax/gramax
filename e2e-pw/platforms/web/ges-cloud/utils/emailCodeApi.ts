import type { Page, Response, Route } from "@playwright/test";

/** What the sign-in screens ask GES Cloud, for `page.route` to answer in place of the server. */
export const SEND_CODE_URL = "**/enterprise-cloud/sso/email/send";
export const VERIFY_CODE_URL = "**/enterprise-cloud/sso/email/verify";

export const CODE_LENGTH = 6;

/** A code that is not `code`: every digit moved by one. */
export const wrongCode = (code: string): string => code.replace(/\d/g, (digit) => String((Number(digit) + 1) % 10));

/** A sent code the resend of which is open at once, so a spec reaches the code screen without a mail. */
export const answerCodeSent = (page: Page): Promise<void> =>
	page.route(SEND_CODE_URL, (route) => route.fulfill({ json: { codeLength: CODE_LENGTH, retryAfterSeconds: 0 } }));

/** Keeps the next request to `url` waiting until the spec answers the route it hands over. */
export const holdNextRequest = async (page: Page, url: string): Promise<{ route: Promise<Route> }> => {
	let hold: (route: Route) => void;
	const route = new Promise<Route>((resolve) => {
		hold = resolve;
	});
	await page.route(url, (held) => hold(held), { times: 1 });
	return { route };
};

export const waitForVerify = (page: Page): Promise<Response> =>
	page.waitForResponse((res) => res.url().endsWith("/enterprise-cloud/sso/email/verify"));
