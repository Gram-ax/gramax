const KEY = "ges.short-link-sign-in";

// GES can return without a code when SSO fails. With a live IdP session another automatic attempt would loop.
export const rememberSignInAttempt = (path: string): boolean => {
	try {
		window.sessionStorage.setItem(KEY, path);
		return true;
	} catch {
		return false;
	}
};

export const takeSignInAttempt = (path: string): boolean => {
	try {
		const attempted = window.sessionStorage.getItem(KEY) === path;
		window.sessionStorage.removeItem(KEY);
		return attempted;
	} catch {
		return true;
	}
};
