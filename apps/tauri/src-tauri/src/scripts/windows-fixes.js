// fixes: https://github.com/Gram-ax/gramax/issues/121
//        https://github.com/Gram-ax/gramax/issues/777
// Windows has no menu bar, so its accelerators live here.
// uses e.code (physical key) so shortcuts work on non-Latin keyboard layouts
const handleShortcuts = (e) => {
	if (e.code === "F12" && !e.ctrlKey && !e.shiftKey && !e.altKey) {
		e.preventDefault();
		window.__TAURI__.core.invoke("open_devtools");
		return;
	}

	// AltGr arrives as Ctrl+Alt: leave it to type characters.
	if (!e.ctrlKey || e.altKey) return;
	switch (e.code) {
		case "KeyN":
		case "KeyT":
			e.preventDefault();
			window.__TAURI__.core.invoke("new_window");
			break;
		case "KeyW":
			e.preventDefault();
			window.close();
			break;
		case "KeyM":
			e.preventDefault();
			window.__TAURI__.core.invoke("minimize_window");
			break;
		case "KeyR":
			e.preventDefault();
			if (e.shiftKey) location.reload();
			else window.refreshPage?.();
			break;
	}
};

if (window.addEventListener) window.addEventListener("keydown", handleShortcuts, true);
else if (document.attachEvent) document.attachEvent("onkeydown", handleShortcuts);
else document.addEventListener("keydown", handleShortcuts, true);
