#![cfg(not(target_family = "wasm"))]

#[macro_use]
extern crate tracing;

#[cfg(test)]
extern crate rstest;

#[macro_use]
extern crate rust_i18n;

mod commands;
mod error;
mod logging;
mod platform;
mod settings;
mod shared;
mod updater;

use std::path::Path;

use anyhow::Context;
use platform::*;

// `tests/print_to_pdf.rs` is an external integration test and needs this reachable; see the comment on
// `macos_print_test_support` in `platform/desktop/mod.rs` for why it isn't a `#[cfg(test)]` unit test instead.
#[cfg(target_os = "macos")]
#[doc(hidden)]
pub use platform::macos_print_test_support;

use shared::http_server::start_ping_server;
use shared::AppBuilder;
use tauri::*;

use crate::error::ShowError;

#[cfg(target_family = "unix")]
const MAX_OPEN_FILES: u64 = 8192;

// Decorations are the window builder's call: a state saved while Windows windows had a frame would restore it.
#[cfg(not(target_os = "android"))]
const WINDOW_STATE_FLAGS: tauri_plugin_window_state::StateFlags =
	tauri_plugin_window_state::StateFlags::all().difference(tauri_plugin_window_state::StateFlags::DECORATIONS);

#[macro_export]
macro_rules! include_script {
  ($path: literal) => {
    include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/scripts/", $path))
  };
  ($path: literal$(, $($args:tt)+)?) => {
    &format!($crate::include_script!($path)$(, $($args)+)?)
  };
}

i18n!("locales");

fn set_locale() {
	let locale = &sys_locale::get_locale().unwrap_or("en".to_string());
	let locale = locale.split_once("-").map(|l| l.0).unwrap_or(locale);
	if ["ru", "en"].contains(&locale) {
		rust_i18n::set_locale(locale);
	} else {
		warn!("unsupported locale: {} ({:?}); using default 'en'", locale, sys_locale::get_locale());
		rust_i18n::set_locale("en");
	}
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
	crate::error::setup_bugsnag_and_panic_hook(option_env!("BUGSNAG_API_KEY").unwrap_or_default().to_string());

	#[cfg(target_family = "unix")]
	if let Err(e) = rlimit::setrlimit(rlimit::Resource::NOFILE, MAX_OPEN_FILES, MAX_OPEN_FILES) {
		error!("failed to set rlimit: {e}");
	}

	set_locale();

	let builder = Builder::default().init().attach_commands().attach_plugins();

	let context = tauri::tauri_build_context!();
	let app = builder.build(context).expect("Can't build app");
	ensure_required_paths_exist(app.handle());

	_ = crate::logging::init_tracing(app.handle()).or_show_with_message("error init tracing");

	#[cfg(any(target_os = "linux", target_os = "windows"))]
	{
		use crate::error::ShowError as _;
		use tauri_plugin_deep_link::DeepLinkExt;
		if !app.deep_link().is_registered("gramax").unwrap_or(false) {
			_ = app.deep_link().register("gramax").or_show();
		}
	};

	let ping_server_app_handle = app.handle().clone();
	start_ping_server(move |req| shared::handle_ping_server(req, &ping_server_app_handle));

	#[cfg(desktop)]
	{
		use crate::updater::legacy::LegacyUpdaterBuilder;
		use crate::updater::schedule::UpdateScheduleExt;

		#[cfg(target_family = "unix")]
		app.handle().setup_menu().expect("unable to setup menu");

		app.handle().setup_update_schedule();

		crate::updater::check_last_install(app.handle());

		let app_updater = app.handle().clone();
		std::thread::spawn(move || {
			use crate::updater::UpdaterExt;
			// Auto-update is a convenience; the editor is the product. A binary started through a
			// symlink is one tauri refuses to update in place — `/tmp` on macOS is a symlink, so a
			// build run from there hits it — and the app has no business dying over that.
			if let Err(err) = app_updater.updater_init() {
				error!("updater is unavailable in this session: {err}");
			}
		});

		app.setup_legacy_updater().expect("unable to setup legacy updater");
	}

	app.manage(shared::FocusedWebviewLabel(std::sync::Mutex::new(None)));
	app.run(platform::on_run_event);
}

impl<R: Runtime> AppBuilder for Builder<R> {
	fn init(self) -> Self {
		self.setup(init::init_app)
	}

	#[allow(clippy::let_and_return)]
	fn attach_plugins(self) -> Self {
		let app = self
			.plugin(plugin_gramax_core::init())
			.plugin(plugin_browser_session::init())
			.plugin(plugin_mail::init())
			.plugin(tauri_plugin_dialog::init())
			.plugin(tauri_plugin_http::init())
			.plugin(tauri_plugin_deep_link::init());

		#[cfg(not(target_os = "android"))]
		let app = app.plugin(
			tauri_plugin_window_state::Builder::new()
				.with_filename("gramax-windows-state")
				.with_state_flags(WINDOW_STATE_FLAGS)
				.with_filter(|label| !plugin_browser_session::is_browser_session_label(label))
				.build(),
		);

		#[cfg(desktop)]
		let app = app
			.plugin(tauri_plugin_shell::init())
			.plugin(tauri_plugin_updater::Builder::new().build());

		app
	}

	fn attach_commands(self) -> Self {
		commands::generate_handler(self)
	}
}

#[tracing::instrument]
pub fn open_path<S: AsRef<Path> + std::fmt::Debug>(uri: S) -> Result<()> {
	_ = uri.as_ref().metadata()?;

	#[cfg(not(target_os = "windows"))]
	open::that_detached(uri.as_ref()).or_show_with_message(&t!("etc.error.open-path", path = uri.as_ref().display()))?;

	#[cfg(target_os = "windows")]
	open::that(uri.as_ref()).or_show_with_message(&t!("etc.error.open-path", path = uri.as_ref().display()))?;

	Ok(())
}

#[tracing::instrument]
pub fn open_url<S: AsRef<str> + std::fmt::Debug>(uri: S) -> Result<()> {
	let url = Url::parse(uri.as_ref()).context("can not open invalid url in web")?;
	open::that(url.to_string()).or_show_with_message(&t!("etc.error.open-url", url = uri.as_ref()))?;
	Ok(())
}

fn ensure_required_paths_exist<R: Runtime>(app: &AppHandle<R>) {
	let paths = app.path();

	for path in [paths.document_dir(), paths.app_cache_dir(), paths.app_config_dir(), paths.app_data_dir()] {
		match path {
			Ok(path) if !path.exists() => {
				if let Err(err) = std::fs::create_dir_all(&path) {
					panic!(
						"Required path `{path}` not found & failed to create. Please create it manually. Error: {err:?}",
						path = path.display(),
						err = err
					);
				}
			}
			Err(err) => error!("required path not found: {err}"),
			_ => {}
		}
	}
}
