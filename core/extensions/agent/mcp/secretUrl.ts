export const normalizeSecretUrl = (url: string): string => url.trim().replace(/([^:/])\/+$/, "$1");
