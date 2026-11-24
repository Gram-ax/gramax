use tauri::*;

use crate::platform::commands::*;
use crate::settings;
use crate::shared::commands::*;

pub fn generate_handler<R: Runtime>(builder: Builder<R>) -> Builder<R> {
	builder.invoke_handler(generate_handler![
		read_env,
		quit,
		get_user_language,
		http_listen_once,
		open_in_web,
		settings::get_settings,
		settings::set_settings,
		close_current_window,
		#[cfg(desktop)]
		minimize_window,
		#[cfg(desktop)]
		open_devtools,
		#[cfg(desktop)]
		show_logs,
		#[cfg(desktop)]
		new_window,
		#[cfg(desktop)]
		open_directory,
		#[cfg(desktop)]
		open_in_explorer,
		#[cfg(desktop)]
		collect_logs,
		#[cfg(desktop)]
		open_window_with_url,
		#[cfg(desktop)]
		move_to_trash,
		#[cfg(desktop)]
		crate::updater::update_check,
		#[cfg(desktop)]
		crate::updater::update_install,
		#[cfg(desktop)]
		crate::updater::update_is_ready,
		#[cfg(desktop)]
		crate::updater::update_take_startup_error,
		#[cfg(desktop)]
		crate::updater::update_cache_clear,
		#[cfg(desktop)]
		crate::updater::update_install_by_path,
		#[cfg(desktop)]
		crate::updater::update_reset_bytes,
		#[cfg(desktop)]
		crate::updater::restart_app,
		#[cfg(desktop)]
		crate::updater::schedule::update_schedule_set,
		#[cfg(target_os = "macos")]
		history_back_forward_go,
		#[cfg(target_os = "macos")]
		history_back_forward_can_go,
		set_language,
		set_session_data,
		#[cfg(target_os = "macos")]
		show_print,
		#[cfg(any(target_os = "macos", target_os = "windows"))]
		crate::platform::print::choose_pdf_destination,
		#[cfg(any(target_os = "macos", target_os = "windows"))]
		crate::platform::print::save_pdf,
		#[cfg(any(target_os = "macos", target_os = "windows"))]
		crate::platform::print::show_in_folder,
		set_badge,
		set_otel_level
	])
}

#[command]
fn set_otel_level(level: String) -> std::result::Result<(), String> {
	let directive = match level.as_str() {
		// Explicit "off": disabling diagnostics must reach this process, which outlives the webview.
		"off" => "off",
		"commands" => "error",
		"important" => "warn",
		"internal" => "info",
		"files" => "debug",
		"full" => "trace",
		_ => return Err(format!("unknown otel level: {level}")),
	};
	crate::logging::reload_filter(directive)
}
