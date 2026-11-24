use opentelemetry::trace::Status;
use std::path::Path;
use tauri::webview::PageLoadEvent;
use tauri::webview::PageLoadPayload;
use tauri::*;
use tracing_opentelemetry::OpenTelemetrySpanExt;

use crate::error::ShowError;

use crate::platform::init::DefaultFallbackUrl;
use crate::shared::AppHandleExt;
use crate::shared::ALLOWED_DOMAINS;

pub mod commands;
pub mod download_callback;
pub mod init;
pub mod menu;
pub mod save_windows;
mod win;

#[cfg(target_os = "macos")]
mod custom_protocol;

#[cfg(any(target_os = "macos", target_os = "windows"))]
pub mod print;

#[cfg(target_os = "macos")]
mod trackpad_scroll;

#[cfg(target_os = "macos")]
mod app_activation;

#[cfg(target_os = "macos")]
mod macos_print;

// `tests/print_to_pdf.rs` drives AppKit/WebKit directly and can't run under the normal test harness (needs the
// process main thread and its own `NSApplication` — see that file), so it stays a real integration test rather
// than a `#[cfg(test)]` unit test. That means it links `gramax` as an external crate and needs these items
// public; everything else about print stays private to this module.
#[cfg(target_os = "macos")]
#[doc(hidden)]
pub mod macos_print_test_support {
	pub use super::macos_print::{run_print_operation, save_pdf, PrintOutcome};
}

#[cfg(target_family = "unix")]
pub use menu::MenuBuilder;

use save_windows::SaveWindowsExt;

// on_navigation callback doesn't distinguish iframe and window's webview
// on_page_load callback is being fired only when main webview loads a new page
pub fn make_on_page_load_callback<R: Runtime>() -> Box<dyn Fn(WebviewWindow<R>, PageLoadPayload) + Send + Sync> {
	Box::new(|wv, payload| {
		if payload.event() != PageLoadEvent::Started {
			return;
		}

		let url = payload.url();

		#[cfg(target_os = "windows")]
		frame_foreign_pages(&wv, url);

		info_span!("on_page_load", url = url.as_str()).in_scope(|| {
			let ok = matches!(url.scheme(), "blob" | "about" | "tauri") || url.domain().is_some_and(|domain| ALLOWED_DOMAINS.contains(&domain));

			tracing::Span::current().set_attribute("allowed", ok);

			if ok {
				return;
			}

			let res = match wv.app_handle().try_state::<DefaultFallbackUrl>() {
				Some(url) => {
					info!(url = url.0.as_str(), "navigating to default fallback url");
					wv.navigate(url.0.clone())
				}
				None => {
					error!("didn't find default fallback url; closing window");
					wv.close()
				}
			}
			.or_show();

			if let Err(err) = res {
				tracing::Span::current().set_status(Status::Error {
					description: err.to_string().into(),
				});
			}
		})
	})
}

// The title bar of an undecorated window is drawn by Gramax's own page; any other page gets the system frame back.
#[cfg(target_os = "windows")]
fn frame_foreign_pages<R: Runtime>(wv: &WebviewWindow<R>, url: &Url) {
	if crate::shared::native_titlebar_requested() || matches!(url.scheme(), "blob" | "about") {
		return;
	}

	let is_app_page = is_app_origin(wv.app_handle(), url);
	if wv.is_decorated().is_ok_and(|decorated| decorated == is_app_page) {
		if let Err(err) = wv.set_decorations(!is_app_page) {
			error!("failed to switch window decorations: {err}");
		}
	}
}

// Mirrors tauri's own app URL: devUrl in dev builds, the tauri.localhost custom protocol otherwise.
#[cfg(target_os = "windows")]
fn is_app_origin<R: Runtime>(app: &AppHandle<R>, url: &Url) -> bool {
	match app.config().build.dev_url.as_ref().filter(|_| tauri::is_dev()) {
		Some(dev_url) => dev_url.origin() == url.origin(),
		None => url.domain() == Some("tauri.localhost"),
	}
}

pub fn make_on_navigate_callback<R: Runtime>(_: String, _: AppHandle<R>) -> Box<dyn Fn(&url::Url) -> bool + Send + Sync> {
	Box::new(move |url| {
		trace_span!("on_navigate", url = url.as_str());
		true
	})
}

#[cfg(target_os = "macos")]
pub fn on_run_event<R: Runtime>(app: &AppHandle<R>, ev: RunEvent) {
	use crate::shared::MainWindowBuilder;

	match ev {
		RunEvent::Opened { urls } => custom_protocol::on_open_asked(app, urls),
		RunEvent::Reopen { .. } => {
			if let Some(window) = find_main_window(app) {
				_ = window.show().or_show();
				_ = window.unminimize().or_show();
				std::thread::sleep(std::time::Duration::from_millis(300));
				_ = window.set_focus().or_show();
			} else {
				_ = MainWindowBuilder::default()
					.build(app)
					.or_show_with_message(&t!("etc.error.build-window"));
			}
		}
		RunEvent::WindowEvent {
			event: WindowEvent::Destroyed,
			..
		} => {
			_ = app.save_windows().or_show();
		}
		RunEvent::ExitRequested { api, .. } => {
			_ = app.save_windows().or_show();
			api.prevent_exit();
		}
		RunEvent::Exit => {
			_ = app.save_windows().or_show();
			install_update_on_exit(app);
			crate::logging::flush_log_writer();
		}
		RunEvent::WindowEvent { label, event, .. } => on_window_event(app, label, event),
		_ => (),
	}
}

#[cfg(target_os = "macos")]
fn find_main_window<R: Runtime>(app: &AppHandle<R>) -> Option<WebviewWindow<R>> {
	app
		.webview_windows()
		.into_iter()
		.find_map(|(label, window)| label.starts_with("gramax-window").then_some(window))
}

#[cfg(not(target_os = "macos"))]
pub fn on_run_event<R: Runtime>(app: &AppHandle<R>, ev: RunEvent) {
	match ev {
		RunEvent::WindowEvent {
			event: WindowEvent::Destroyed { .. },
			..
		} => _ = app.save_windows().or_show(),
		RunEvent::Exit => {
			_ = app.save_windows().or_show();
			install_update_on_exit(app);
			crate::logging::flush_log_writer();
		}
		RunEvent::WindowEvent { label, event, .. } => on_window_event(app, label, event),
		_ => (),
	}
}

fn install_update_on_exit<R: Runtime>(app: &AppHandle<R>) {
	use crate::updater::UpdaterExt as _;

	if let Ok(updater) = app.updater() {
		updater.install_on_exit();
	}
}

fn on_window_event<R: Runtime>(app: &AppHandle<R>, label: String, event: WindowEvent) {
	if let WindowEvent::Focused(true) = event {
		app.set_focused_webview(label);
	}
}

fn assert_can_write<P: AsRef<Path>>(path: P) -> Result<()> {
	let path = path.as_ref();
	let res = check_can_write(path);

	if res.as_ref().is_err() {
		rfd::MessageDialog::new()
			.set_level(rfd::MessageLevel::Error)
			.set_title(t!("file-download.fail"))
			.set_description(t!("file-download.no-permissions", path = &path.parent().unwrap_or(path).display()))
			.set_buttons(rfd::MessageButtons::Ok)
			.show();
	}

	Ok(res?)
}

/// An existing file is opened for writing without truncation: the PDF export checks its destination before
/// generating, and a probe that emptied or removed the file would lose it if the export then failed.
fn check_can_write(path: &Path) -> std::io::Result<()> {
	if path.exists() {
		return std::fs::OpenOptions::new().write(true).open(path).map(|_| ());
	}

	std::fs::File::create(path)?;
	if let Some(parent) = path.parent() {
		let filename = path.file_name().unwrap_or_default();
		if !std::fs::read_dir(parent)?.any(|p| p.as_ref().map(|p| p.file_name().as_os_str() == filename).unwrap_or(false)) {
			return Err(std::io::Error::new(std::io::ErrorKind::NotFound, "File not found"));
		}
	}

	std::fs::remove_file(path)
}

#[cfg(test)]
mod tests {
	use super::check_can_write;

	fn scratch(name: &str) -> std::path::PathBuf {
		let dir = std::env::temp_dir().join(format!("gramax-check-can-write-{}", std::process::id()));
		std::fs::create_dir_all(&dir).unwrap();
		dir.join(name)
	}

	#[test]
	fn an_existing_file_keeps_its_content() {
		let path = scratch("existing.pdf");
		std::fs::write(&path, b"previous export").unwrap();

		check_can_write(&path).unwrap();

		assert_eq!(std::fs::read(&path).unwrap(), b"previous export");
	}

	#[test]
	fn a_new_path_is_left_empty() {
		let path = scratch("new.pdf");
		_ = std::fs::remove_file(&path);

		check_can_write(&path).unwrap();

		assert!(!path.exists());
	}
}
