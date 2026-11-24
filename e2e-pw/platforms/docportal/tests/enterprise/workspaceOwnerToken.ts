import { env } from "@utils/utils";

/** The cookies a response sets, as one `Cookie` header. */
const cookiesOf = (res: Response) =>
	res.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0])
		.join("; ");

/**
 * The GES token of a test account of the stand (`E2E_TEST_<role>_USERNAME`), got the way a browser gets one from the
 * GES test sign-in: the sign-in page keeps `from` and `redirect` in cookies, the form answers with a redirect that
 * carries a one-time code, and the code is exchanged for the token. The run needs no secret from outside.
 * `redirect` has to be an address GES lets sign in (ALLOWED_GRAMAX_URLS), else it sends the code to the first of them.
 */
export const getUserToken = async (role: string, redirect: string): Promise<string> => {
	const ges = env("GES_URL");

	const page = await fetch(`${ges}/sso/login?from=/&redirect=${encodeURIComponent(redirect)}`, {
		redirect: "manual",
	});
	const signedIn = await fetch(`${ges}/sso/login`, {
		method: "POST",
		redirect: "manual",
		headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookiesOf(page) },
		body: new URLSearchParams({
			username: env(`E2E_TEST_${role}_USERNAME`),
			password: env(`E2E_TEST_${role}_PASSWORD`),
		}),
	});

	const location = signedIn.headers.get("location");
	const oneTimeCode = location ? new URL(location, redirect).searchParams.get("oneTimeCode") : null;
	if (!oneTimeCode) throw new Error(`GES sign-in of ${role} answered ${signedIn.status} without a code`);

	const exchanged = await fetch(`${ges}/enterprise/sso/token`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ oneTimeCode }),
	});
	if (!exchanged.ok) throw new Error(`GES did not give the token of ${role}: ${exchanged.status}`);

	return await exchanged.text();
};

export const getWorkspaceOwnerToken = (redirect: string): Promise<string> => getUserToken("WORKSPACE_OWNER", redirect);
