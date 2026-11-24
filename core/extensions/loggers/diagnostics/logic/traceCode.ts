/** Makes a bare trace id greppable in issues and chats; the receiver returns the id without it. */
export const TRACE_CODE_PREFIX = "trace-";

export const traceCode = (id: string): string => `${TRACE_CODE_PREFIX}${id}`;

export default traceCode;
