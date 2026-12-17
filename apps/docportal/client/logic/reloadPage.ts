/** A full page load of the current address: the server sends the page with the scripts of its own build. */
export const reloadPage = (): void => {
	window.location.reload();
};
