const catalogSubject = (workspacePath: string, catalogName: string): string =>
	JSON.stringify([workspacePath, catalogName]);

export default catalogSubject;
