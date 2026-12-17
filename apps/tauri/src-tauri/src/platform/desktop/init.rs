use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::atomic::Ordering;
use std::sync::Mutex;

use tauri::*;

use crate::shared::MainWindowBuilder;

use super::save_windows::SaveWindowsExt;

pub static INITED: AtomicBool = AtomicBool::new(false);

pub struct OpenUrl(pub Mutex<Option<String>>);

pub struct DefaultFallbackUrl(pub Url);

type InitResult = std::result::Result<(), Box<dyn std::error::Error>>;

#[tracing::instrument(skip_all)]
pub fn window_post_init<R: Runtime>(w: &WebviewWindow<R>) -> Result<()> {
	#[cfg(target_os = "macos")]
	show_after_restored_zoom(w)?;

	#[cfg(target_os = "macos")]
	w.with_webview(|webview| unsafe {
		let webview: &objc2_web_kit::WKWebView = &*webview.inner().cast();
		// webview.setAllowsBackForwardNavigationGestures(true);
		webview.setAllowsMagnification(true);
	})?;

	w.app_handle().manage(DefaultFallbackUrl(app_base_url(w.app_handle())));

	crate::logging::force_find_processes(w.app_handle())?;

	Ok(())
}

// The window-state plugin shows a restored window at once and queues the zoom of a maximized one on the main
// queue. Zooming a visible window runs AppKit's resize animation in a nested run loop: ~0.4 s during which the
// page does not start loading. Hidden until that queued zoom has run, the window zooms instantly.
// Only a window built on the main thread is ahead of that zoom: the windows of a session, restored at start. There
// `hide` runs at once. From another thread (a new window from the menu or a command) it goes through the event loop
// and may come after the `show` below, leaving the window hidden.
#[cfg(target_os = "macos")]
fn show_after_restored_zoom<R: Runtime>(w: &WebviewWindow<R>) -> Result<()> {
	if objc2::MainThreadMarker::new().is_none() || !w.is_visible()? {
		return Ok(());
	}
	w.hide()?;
	let w = w.clone();
	dispatch2::DispatchQueue::main().exec_async(move || {
		_ = w.show();
		_ = w.set_focus();
	});
	Ok(())
}

#[tracing::instrument(skip_all)]
pub fn init_app<R: Runtime>(app: &mut App<R>) -> InitResult {
	crate::logging::init_mem_watching(app.handle())?;

	#[cfg(target_os = "macos")]
	super::trackpad_scroll::watch_trackpad_scroll(app.handle().clone());

	#[cfg(target_os = "windows")]
	if let Err(e) = windows_init_badges(app) {
		error!("failed to init badges: {}", e);
	}

	app.on_menu_event(super::menu::on_menu_event);

	std::env::remove_var("ROOT_PATH");

	let window = match app.handle().reopen_windows()? {
		Some(window) => window,
		None => MainWindowBuilder::default().build(app)?,
	};

	#[cfg(target_os = "macos")]
	super::app_activation::open_window_on_activation(app.handle().clone());

	let opened_path = app
		.try_state::<OpenUrl>()
		.as_deref()
		.and_then(|m| m.0.lock().unwrap().take())
		.or(std::env::args().skip(1).find(|arg| !arg.starts_with("--")));

	if opened_path.is_none() {
		app.manage(OpenUrl(Mutex::new(None)));
	}

	if let Some(ref path) = opened_path {
		let url = deep_link_url(&app_base_url(app.handle()), path);
		info!("open url in window: {label:?}, url: {url}", label = window.label());
		window.navigate(url)?;
	}

	std::env::set_var("GRAMAX_VERSION", app.package_info().version.to_string());
	std::env::set_var("USER_DATA_PATH", user_data_path(app));
	std::env::set_var("OS", std::env::consts::OS);

	#[cfg(target_os = "macos")]
	{
		let is_installed = cfg!(debug_assertions)
			|| std::env::current_exe()
				.map(|p| p.to_string_lossy().contains("/Applications/"))
				.unwrap_or(false);
		std::env::set_var("MACOS_IS_INSTALLED", if is_installed { "true" } else { "false" });
	}

	let documents_dir = &app.path().document_dir();

	#[cfg(target_os = "macos")]
	let documents_dir = documents_dir
		.as_ref()
		.expect("Failed to find documents directory: probably $HOME env var is not set");

	#[cfg(target_os = "windows")]
	let documents_dir = documents_dir.as_ref().expect("Failed to find documents directory");

	#[cfg(target_os = "linux")]
	let documents_dir = documents_dir
		.as_ref()
		.expect("Failed to find documents directory: probably $XDG_DOCUMENTS_DIR env var is not set");

	#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
	let documents_dir = documents_dir.as_ref().expect("Failed to find documents directory");

	std::env::set_var("GRAMAX_DEFAULT_WORKSPACE_PATH", Path::new(documents_dir).join("Gramax/default"));

	INITED.store(true, Ordering::Relaxed);
	Ok(())
}

pub fn user_data_path<R: Runtime, M: Manager<R>>(app: &M) -> std::path::PathBuf {
	app.path().app_config_dir().expect("Config directory doesn't exists")
}

// Mirrors tauri's own `AppManager::get_app_url(false)`: WebView2 on Windows returns `about:blank` from
// `window.url()` until the initial async navigation commits, so startup code cannot derive the app URL from it.
fn app_base_url<R: Runtime>(app: &AppHandle<R>) -> Url {
	let build = &app.config().build;
	let frontend_dist_url = match build.frontend_dist.as_ref() {
		Some(tauri::utils::config::FrontendDist::Url(url)) => Some(url),
		_ => None,
	};

	resolve_app_base_url(tauri::is_dev(), build.dev_url.as_ref(), frontend_dist_url, cfg!(target_os = "windows"))
}

fn resolve_app_base_url(is_dev: bool, dev_url: Option<&Url>, frontend_dist_url: Option<&Url>, is_windows: bool) -> Url {
	let configured = if is_dev { dev_url } else { frontend_dist_url };
	if let Some(url) = configured {
		return url.clone();
	}

	if is_windows {
		Url::parse("http://tauri.localhost/").unwrap()
	} else {
		Url::parse("tauri://localhost/").unwrap()
	}
}

fn deep_link_url(base: &Url, opened_path: &str) -> Url {
	let path = opened_path.split_once("://").map(|(_, path)| path).unwrap_or(opened_path);
	let (rest, fragment) = match path.split_once('#') {
		Some((rest, fragment)) => (rest, Some(fragment)),
		None => (path, None),
	};
	let (pathname, query) = match rest.split_once('?') {
		Some((pathname, query)) => (pathname, Some(query)),
		None => (rest, None),
	};
	let trimmed = pathname.trim_start_matches('/');
	let mut url = base.clone();
	url.set_path(if trimmed.is_empty() { "/" } else { trimmed });
	url.set_query(query);
	url.set_fragment(fragment);
	url
}

#[cfg(target_os = "windows")]
pub struct Badges<'b>(Vec<tauri::image::Image<'b>>);

#[cfg(target_os = "windows")]
impl Badges<'_> {
	pub fn set_badge<R: Runtime>(window: &WebviewWindow<R>, count: Option<usize>) -> tauri::Result<()> {
		let Some(badges) = window.app_handle().try_state::<Badges>() else {
			return Ok(());
		};

		let badge = match count {
			Some(0) | None => return window.set_overlay_icon(None),
			Some(count) => badges.0.get(count.clamp(0, badges.0.len()) - 1).cloned(),
		};

		window.set_overlay_icon(badge)?;
		Ok(())
	}
}

#[cfg(target_os = "windows")]
pub fn windows_init_badges<R: Runtime>(app: &App<R>) -> anyhow::Result<()> {
	const BADGES_BYTES: &[u8] = include_bytes!("../../../icons/badges.tar.xz");

	use std::io::Read;
	use tauri::image::Image;

	let mut xz = Vec::new();
	lzma_rs::xz_decompress(&mut std::io::Cursor::new(BADGES_BYTES), &mut xz)?;
	let mut archive = tar::Archive::new(std::io::Cursor::new(xz));

	let mut badges = Vec::<(usize, Image)>::with_capacity(100);

	for entry in archive.entries()? {
		let mut entry = entry?;
		let mut buf = Vec::<u8>::with_capacity(1024);
		entry.read_to_end(&mut buf)?;
		let name = entry.path()?.to_path_buf();

		let number = name
			.file_name()
			.and_then(|name| name.to_str())
			.and_then(|name| name.split_once("_").map(|(_, num)| num))
			.and_then(|num| num.split_once(".").map(|(num, _)| num))
			.and_then(|num| num.parse::<usize>().ok())
			.unwrap_or(usize::MAX);

		let image = Image::from_bytes(&buf)?;
		badges.push((number, image));
	}

	badges.sort_by(|(a, _), (b, _)| a.cmp(b));
	let badges = Badges(badges.into_iter().map(|(_, image)| image).collect());

	info!("loaded {} badges", badges.0.len());
	app.manage(badges);

	Ok(())
}

#[cfg(test)]
mod tests {
	use super::{deep_link_url, resolve_app_base_url, Url};

	#[test]
	fn windows_prod_base_url_is_tauri_localhost() {
		let dev_url = Url::parse("http://localhost:5173").unwrap();
		assert_eq!(
			resolve_app_base_url(false, Some(&dev_url), None, true).as_str(),
			"http://tauri.localhost/"
		);
	}

	#[test]
	fn unix_prod_base_url_is_tauri_scheme() {
		let dev_url = Url::parse("http://localhost:5173").unwrap();
		assert_eq!(resolve_app_base_url(false, Some(&dev_url), None, false).as_str(), "tauri://localhost/");
	}

	#[test]
	fn dev_build_prefers_dev_url() {
		let dev_url = Url::parse("http://localhost:5173").unwrap();
		let dist_url = Url::parse("https://app.gram.ax/").unwrap();
		assert_eq!(
			resolve_app_base_url(true, Some(&dev_url), Some(&dist_url), true).as_str(),
			"http://localhost:5173/"
		);
	}

	#[test]
	fn prod_build_uses_frontend_dist_url_when_configured() {
		let dev_url = Url::parse("http://localhost:5173").unwrap();
		let dist_url = Url::parse("https://app.gram.ax/").unwrap();
		assert_eq!(
			resolve_app_base_url(false, Some(&dev_url), Some(&dist_url), true).as_str(),
			"https://app.gram.ax/"
		);
	}

	#[test]
	fn windows_deep_link_builds_http_tauri_localhost_url() {
		let base = resolve_app_base_url(false, None, None, true);
		let url = deep_link_url(&base, "gramax://haleon/modul-prognozirovaniya/opisanie-biznes-processov-prognozirovaniya");
		assert_eq!(
			url.as_str(),
			"http://tauri.localhost/haleon/modul-prognozirovaniya/opisanie-biznes-processov-prognozirovaniya"
		);
	}

	#[test]
	fn deep_link_preserves_query_fragment_and_trims_extra_slashes() {
		let base = resolve_app_base_url(false, None, None, true);
		let url = deep_link_url(&base, "gramax:///ics/haleon/develop/-/article?tab=1#section");
		assert_eq!(url.as_str(), "http://tauri.localhost/ics/haleon/develop/-/article?tab=1#section");
	}

	#[test]
	fn empty_deep_link_lands_on_root() {
		for is_windows in [true, false] {
			let base = resolve_app_base_url(false, None, None, is_windows);
			assert_eq!(deep_link_url(&base, "gramax://").as_str(), base.as_str());
			assert_eq!(deep_link_url(&base, "gramax:///").as_str(), base.as_str());
		}
	}

	#[test]
	fn deep_link_cannot_escape_app_origin() {
		let base = resolve_app_base_url(false, None, None, true);
		for raw in ["gramax:////evil.com/phish", "gramax://https://evil.com/phish"] {
			let url = deep_link_url(&base, raw);
			assert_eq!(url.scheme(), "http");
			assert_eq!(url.domain(), Some("tauri.localhost"));
		}
	}
}
