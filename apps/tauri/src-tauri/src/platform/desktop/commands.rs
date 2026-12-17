use std::path::Path;
use std::path::PathBuf;

use crate::error::ShowError;
#[cfg(target_family = "unix")]
use crate::platform::desktop::menu::MenuBuilder;
use crate::shared::MainWindowBuilder;
use tauri::*;
use tauri_otel_context::OtelContext;

#[command]
pub fn close_current_window<R: Runtime>(_otel: OtelContext, app: AppHandle<R>, window: WebviewWindow<R>) -> Result<()> {
	let url = window.url()?;
	let query = url.query();
	app.emit_to(window.label(), "on_window_close", query)?;
	window.close()?;
	Ok(())
}

#[command]
pub fn new_window<R: Runtime>(_otel: OtelContext, app: AppHandle<R>) -> Result<()> {
	std::thread::spawn(move || {
		MainWindowBuilder::default()
			.build(&app)
			.or_show_with_message(&t!("etc.error.build-window"))
	});

	Ok(())
}

#[command]
pub fn minimize_window<R: Runtime>(_otel: OtelContext, window: WebviewWindow<R>) -> Result<()> {
	window.minimize()?;
	Ok(())
}

#[command]
pub fn open_devtools<R: Runtime>(_otel: OtelContext, window: WebviewWindow<R>) {
	window.open_devtools();
}

#[command]
pub fn show_logs<R: Runtime>(_otel: OtelContext, app: AppHandle<R>) {
	open_logs_dir(&app);
}

pub fn open_logs_dir<R: Runtime>(app: &AppHandle<R>) {
	let Ok(data_dir) = app.path().app_data_dir().or_show() else {
		return;
	};

	if data_dir.join("logs").exists() {
		_ = open::that_detached(data_dir.join("logs")).or_show();
	} else {
		_ = open::that_detached(data_dir).or_show();
	}
}

#[command(async)]
pub fn open_directory(_otel: OtelContext) -> Option<PathBuf> {
	rfd::FileDialog::new().pick_folder()
}

#[command]
pub fn open_in_default_app(_otel: OtelContext, path: &Path) -> Result<()> {
	if plugin_gramax_core::utils::is_lfs_pointer(path)? {
		return Err(anyhow::anyhow!("lfs-pointer").into());
	}

	crate::open_path(path)?;
	Ok(())
}

#[command(async)]
pub fn show_in_folder(_otel: OtelContext, path: PathBuf) -> Result<()> {
	if path.is_dir() {
		return crate::open_path(&path);
	}

	#[cfg(target_os = "macos")]
	{
		let status = std::process::Command::new("open").arg("-R").arg(&path).status()?;
		match status.success() {
			true => Ok(()),
			false => Err(anyhow::anyhow!("open -R {} exited with {status}", path.display()).into()),
		}
	}

	#[cfg(target_os = "windows")]
	{
		use std::os::windows::process::CommandExt;

		// Explorer exits with 1 even after it selected the file, so only a failed start is an error.
		// Raw, because Explorer wants the quotes around the path only, not around the whole `/select,` switch.
		// Explorer rejects forward slashes in `/select,`, while frontend `Path` values always use them.
		let path = path.to_string_lossy().replace('/', "\\");
		std::process::Command::new("explorer").raw_arg(format!("/select,\"{path}\"")).spawn()?;
		Ok(())
	}

	#[cfg(not(any(target_os = "macos", target_os = "windows")))]
	{
		let target = path.parent().filter(|parent| !parent.as_os_str().is_empty()).unwrap_or(&path);
		crate::open_path(target)
	}
}

#[cfg(target_os = "macos")]
#[command(async)]
pub async fn show_print<R: Runtime>(_otel: OtelContext, window: WebviewWindow<R>) -> Result<()> {
	use super::macos_print::PrintOutcome;
	use objc2_foundation::NSCopying;
	use std::time::Duration;

	// Safety net: if AppKit ever skips didRunSelector, the leaked `Box<Done>` (platform/desktop/macos_print.rs)
	// leaves `receiver` unresolved and the command would otherwise hang forever. The clock starts at invocation, so it
	// also covers the time the print sheet and the save panel sit open with user input — an hour comfortably
	// outlasts any real print session without cutting one short.
	const PRINT_TIMEOUT: Duration = Duration::from_secs(60 * 60);

	let (sender, receiver) = tokio::sync::oneshot::channel();

	window.with_webview(move |webview| unsafe {
		let ns_window: &objc2_app_kit::NSWindow = &*webview.ns_window().cast();
		let webview: &objc2_web_kit::WKWebView = &*webview.inner().cast();
		// A copy, not the process-wide shared NSPrintInfo: AppKit can stamp a cancellation onto the object an
		// operation printed from, and the next export would then read that stamp back as its own outcome.
		let print_info = objc2_app_kit::NSPrintInfo::sharedPrintInfo().copy();
		// Match Wry's PrintOptions::default(). The shared NSPrintInfo keeps the printer's previous margins;
		// without resetting them, WebKit clips the page footer (including the page number).
		print_info.setTopMargin(0.0);
		print_info.setRightMargin(0.0);
		print_info.setBottomMargin(0.0);
		print_info.setLeftMargin(0.0);
		let print_operation = webview.printOperationWithPrintInfo(&print_info);
		super::macos_print::run_print_operation(&print_operation, ns_window, move |outcome| {
			let _ = sender.send(outcome);
		});
	})?;

	match tokio::time::timeout(PRINT_TIMEOUT, receiver).await {
		Ok(Ok(PrintOutcome::Printed | PrintOutcome::Cancelled)) => Ok(()),
		_ => Err(anyhow::anyhow!("print operation failed").into()),
	}
}

#[command]
pub fn set_language<R: Runtime>(_otel: OtelContext, app: AppHandle<R>, language: &str) -> Result<()> {
	if !["ru", "en"].contains(&language) {
		let err = anyhow::anyhow!("invalid language provided; available `ru`, `en` but got: `{}`", language);
		return Err(err.into());
	}

	rust_i18n::set_locale(language);

	#[cfg(target_family = "unix")]
	app.setup_menu()?;

	app.emit("on_language_changed", language)?;
	Ok(())
}

#[command(async)]
pub fn open_window_with_url<R: Runtime>(_otel: OtelContext, app: AppHandle<R>, url: Url) -> Result<()> {
	MainWindowBuilder::default().url(url.path()).build(&app)?;
	Ok(())
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
#[command]
pub fn set_badge<R: Runtime>(_otel: OtelContext, window: WebviewWindow<R>, count: Option<i64>) -> Result<()> {
	window.set_badge_count(count)?;
	Ok(())
}

#[cfg(target_os = "windows")]
#[command]
pub fn set_badge<R: Runtime>(_otel: OtelContext, window: WebviewWindow<R>, count: Option<usize>) -> Result<()> {
	super::init::Badges::set_badge(&window, count)?;
	Ok(())
}

fn parse_log_scope(scope: &str) -> std::result::Result<crate::logging::LogScope, String> {
	use crate::logging::LogScope;

	match scope {
		"session" => Ok(LogScope::Session),
		"today" => Ok(LogScope::Today),
		"7d" => Ok(LogScope::Last7Days),
		"all" => Ok(LogScope::All),
		other => Err(format!("unknown log scope: {other}")),
	}
}

#[command]
pub fn collect_logs<R: Runtime>(_otel: OtelContext, app: AppHandle<R>, scope: String) -> std::result::Result<(), String> {
	let scope = parse_log_scope(&scope)?;

	// Archiving reads every scoped file and pops a blocking save dialog — keep it off the command thread.
	std::thread::spawn(move || {
		_ = crate::logging::collect_logs(&app, scope).or_show();
	});

	Ok(())
}

// Async: a long session reads hundreds of megabytes, which must not hold the main thread.
#[command(async)]
pub fn read_logs<R: Runtime>(_otel: OtelContext, app: AppHandle<R>, scope: String) -> std::result::Result<Vec<(String, String)>, String> {
	crate::logging::read_logs(&app, parse_log_scope(&scope)?).map_err(|error| error.to_string())
}

#[cfg(target_os = "macos")]
#[command]
pub fn history_back_forward_go<R: Runtime>(_otel: OtelContext, window: WebviewWindow<R>, forward: bool) -> Result<()> {
	window.with_webview(move |webview| unsafe {
		let webview: &objc2_web_kit::WKWebView = &*webview.inner().cast();
		if forward {
			webview.goForward();
		} else {
			webview.goBack();
		}
	})?;
	Ok(())
}

#[cfg(target_os = "macos")]
#[command]
pub async fn history_back_forward_can_go<R: Runtime>(_otel: OtelContext, window: WebviewWindow<R>) -> Result<(bool, bool)> {
	drop(_otel);
	let (sender, receiver) = tokio::sync::oneshot::channel();

	window.with_webview(move |webview| unsafe {
		let webview: &objc2_web_kit::WKWebView = &*webview.inner().cast();
		let _ = sender.send((webview.canGoBack(), webview.canGoForward()));
	})?;

	Ok(receiver.await.unwrap())
}

#[command]
pub fn move_to_trash<R: Runtime>(_otel: OtelContext, window: Window<R>, path: &Path) -> std::result::Result<(), String> {
	use std::sync::OnceLock;
	use tauri_plugin_dialog::DialogExt;
	use tauri_plugin_dialog::MessageDialogButtons;

	static DIALOG_DID_SHOWED: OnceLock<()> = OnceLock::new();

	#[cfg(target_os = "macos")]
	let trash_result = {
		use trash::macos::TrashContextExtMacos;
		let mut trash_ctx = trash::TrashContext::default();
		trash_ctx.set_delete_method(trash::macos::DeleteMethod::NsFileManager);
		trash_ctx.delete(path)
	};

	#[cfg(not(target_os = "macos"))]
	let trash_result = trash::delete(path);

	let Err(err) = trash_result else { return Ok(()) };

	if DIALOG_DID_SHOWED.get().is_some() {
		return Err(err.to_string());
	}

	_ = DIALOG_DID_SHOWED.set(());

	let message = match &err {
		trash::Error::CouldNotAccess { target: _ } => t!("trash.no-permissions", path = path.display()),
		err => t!("trash.fail", path = path.display(), err = err.to_string()),
	};

	window
		.dialog()
		.message(message)
		.title(t!("trash.title"))
		.kind(tauri_plugin_dialog::MessageDialogKind::Error)
		.parent(&window)
		.buttons(MessageDialogButtons::Ok)
		.show(|_| {});

	Err(err.to_string())
}
