#![cfg(desktop)]

mod download;
mod lock;
mod metrics;

pub mod error;
pub mod legacy;
pub mod schedule;

use std::path::PathBuf;
use std::time::Duration;
use std::time::Instant;
use std::time::SystemTime;
use tauri::http::HeaderName;
use tauri::process::restart;
use tauri::*;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_updater as inner;
use tokio::sync::Mutex;
use tracing_opentelemetry::OpenTelemetrySpanExt;

use crate::platform::save_windows::SaveWindowsExt as _;
use crate::updater::download::Downloaded;
use crate::updater::download::UpdateCache;
use crate::updater::error::UpdaterError;
use crate::updater::lock::LaunchAction;
use crate::updater::lock::UpdatingLock;
use crate::updater::metrics::SettingsExt;
use crate::updater::schedule::UpdateScheduleExt as _;

const TAG: &str = "updater";

// Without a timeout a request on a connection that went dead after sleep or a network switch never ends,
// and the menu item stays at «Checking...» until the app is restarted.
const CHECK_TIMEOUT: Duration = Duration::from_secs(30);
const ENTERPRISE_VERSION_TIMEOUT: Duration = Duration::from_secs(10);

type Result<T> = std::result::Result<T, UpdaterError>;

pub trait UpdaterExt<R: Runtime> {
	fn updater_init(&self) -> Result<()>;
	/// `Err(Unavailable)` when the updater could not be built at startup — see `UpdaterError::Unavailable`.
	fn updater(&self) -> Result<State<'_, Updater<R>>>;
}

#[derive(serde::Serialize, Debug, Clone, Copy, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum UpdateCheckOutcome {
	UpToDate,
	UpdateFound,
	InProgress,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum UpdateKind {
	Hotfix,
	Release,
}

impl UpdateKind {
	pub fn of(current: &semver::Version, new: &semver::Version) -> Self {
		if (current.major, current.minor) == (new.major, new.minor) {
			Self::Hotfix
		} else {
			Self::Release
		}
	}
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum CheckRequest {
	/// The launch check and the timer: a hotfix is downloaded quietly and installed on exit.
	Background,
	/// The user asked from a window; the window shows what is found.
	Manual,
	/// The app menu asks with native dialogs, so no `update:*` events.
	Menu,
}

impl CheckRequest {
	fn announces(self, installs_quietly: bool) -> bool {
		self != Self::Background || !installs_quietly
	}

	fn emits_events(self) -> bool {
		self != Self::Menu
	}
}

/// `failed` is the version whose install on exit did not go through: it waits for the user like a release does.
fn installs_quietly(kind: UpdateKind, quiet_install_possible: bool, version: &semver::Version, failed: Option<&semver::Version>) -> bool {
	kind == UpdateKind::Hotfix && quiet_install_possible && failed != Some(version)
}

struct ReadyUpdate {
	bytes: Vec<u8>,
	update: inner::Update,
	version: semver::Version,
	kind: UpdateKind,
	announced: bool,
}

pub struct Updater<R: Runtime> {
	app: AppHandle<R>,
	inner: Mutex<inner::Updater>,
	cache: UpdateCache<R>,

	ready_update: Mutex<Option<ReadyUpdate>>,
	/// The user asked from a window while a quiet download was running: announce the update once it is downloaded.
	/// Taken together with `ready_update`, so a request cannot slip in between the end of a check and its unlock.
	announce_requested: std::sync::Mutex<bool>,
}

impl<R: Runtime> Updater<R> {
	pub fn new(app: AppHandle<R>) -> Result<Self> {
		use tauri_plugin_updater::UpdaterExt;

		// reqwest is built without a crypto provider; the plugin installs one only on its first check,
		// and the GES version request goes before it.
		_ = rustls::crypto::ring::default_provider().install_default();

		let own_version = app.package_info().version.clone();
		let updater = app
			.updater_builder()
			.version_comparator(|v, r| versions_differ(v, r.version))
			.signed_version_comparator(move |signed, announced| is_same_release(&own_version, signed, announced));

		let updater = if let Some(id) = app.get_metric_id()? {
			let metrics = metrics::Metric::new(app.clone(), id.0);
			updater.headers(metrics.as_headers())
		} else {
			updater
		};

		Ok(Self {
			app: app.clone(),
			inner: Mutex::new(updater.build()?),
			cache: UpdateCache::new(app.clone()),
			ready_update: Mutex::new(None),
			announce_requested: std::sync::Mutex::new(false),
		})
	}

	pub async fn check(&self, request: CheckRequest) -> Result<UpdateCheckOutcome> {
		self.app.update_schedule().record_check(SystemTime::now());
		let result = self.check_and_download(request).await;
		if result.as_ref().is_err_and(|e| e.is_unreachable()) {
			self.app.update_schedule().record_unreachable(SystemTime::now());
		}
		result
	}

	async fn check_and_download(&self, request: CheckRequest) -> Result<UpdateCheckOutcome> {
		self.span_add_endpoints();

		let mut ready_update = {
			let mut announce_requested = self.announce_requested.lock().unwrap();
			let Ok(ready_update) = self.ready_update.try_lock() else {
				info!(target: TAG, "update already in progress - tried to lock already locked `update_bytes` mutex; skip check");
				*announce_requested |= request == CheckRequest::Manual;
				return Ok(UpdateCheckOutcome::InProgress);
			};
			ready_update
		};

		let outcome = self.download_latest(&mut ready_update, request).await;

		let mut announce_requested = self.announce_requested.lock().unwrap();
		let requested = std::mem::take(&mut *announce_requested);
		if let (Ok(UpdateCheckOutcome::UpdateFound), Some(ready)) = (&outcome, ready_update.as_mut()) {
			ready.announced |= requested;
			if ready.announced && (request.emits_events() || requested) {
				self.app.emit("update:ready", ())?;
			}
		}
		drop(ready_update);
		drop(announce_requested);
		outcome
	}

	/// Waits out a check another caller is running and announces whatever it left downloaded.
	pub async fn announce_after_running_check(&self) -> bool {
		let mut ready_update = self.ready_update.lock().await;
		ready_update.as_mut().map(|ready| ready.announced = true).is_some()
	}

	async fn download_latest(&self, ready_update: &mut Option<ReadyUpdate>, request: CheckRequest) -> Result<UpdateCheckOutcome> {
		let started = Instant::now();
		self.try_setup_ges_version_header().await.map_err(|e| {
			warn!(target: TAG, "failed to check enterprise version: {}", e);
			UpdaterError::CheckEnterpriseVersion(Box::new(e))
		})?;
		record_phase("enterprise_version", started);

		let started = Instant::now();
		let checked = tokio::time::timeout(CHECK_TIMEOUT, async { self.inner.lock().await.check().await })
			.await
			.map_err(|_| UpdaterError::TimedOut {
				phase: "check",
				after: CHECK_TIMEOUT,
			})?;
		record_phase("check", started);

		let Some(update) = checked? else {
			info!(target: TAG, "no updates found");
			return Ok(UpdateCheckOutcome::UpToDate);
		};

		let version: semver::Version = update.version.parse()?;
		let kind = UpdateKind::of(&update.current_version.parse()?, &version);
		let quiet = installs_quietly(kind, silent_install_supported(), &version, self.failed_version().as_ref());
		let announce = request.announces(quiet);

		if let Some(prev) = ready_update.as_mut().filter(|prev| prev.version == version) {
			prev.announced |= announce;
			return Ok(UpdateCheckOutcome::UpdateFound);
		}

		info!(target: TAG, current = update.current_version, new = update.version, ?kind, "update fetched");
		let silent = !(announce && request.emits_events());
		let bytes = self.download(&update, silent).await?;
		crate::logging::log_updater_event(
			&self.app,
			&format!(
				"downloaded from={} to={} kind={kind:?} quiet={quiet}",
				update.current_version, update.version
			),
		);
		let announced = announce || ready_update.as_ref().is_some_and(|prev| prev.announced);
		ready_update.replace(ReadyUpdate {
			bytes,
			update,
			version,
			kind,
			announced,
		});
		Ok(UpdateCheckOutcome::UpdateFound)
	}

	async fn download(&self, update: &inner::Update, silent: bool) -> Result<Vec<u8>> {
		let started = Instant::now();
		let bytes = self.cache.prepare_to_install(update, silent).await?;
		record_phase("download", started);
		tracing::Span::current().set_attribute("update.download_bytes", bytes.len() as i64);
		Ok(bytes)
	}

	pub fn download_progress(&self) -> Option<Downloaded> {
		self.cache.watch.current()
	}

	pub fn is_ready(&self) -> bool {
		self
			.ready_update
			.try_lock()
			.is_ok_and(|g| g.as_ref().is_some_and(|ready| ready.announced))
	}

	pub fn install(&self) -> Result<()> {
		match self.ready_update.try_lock().map(|mut update_bytes| update_bytes.take()) {
			Ok(Some(ReadyUpdate { bytes, update, .. })) => {
				self.install_inner(update, bytes)?;
			}
			Ok(None) => {
				info!(target: TAG, "no update to install");
			}
			Err(_) => {
				info!(target: TAG, "update already in progress - tried to lock already locked `update_bytes` mutex; skip install");
			}
		}

		Ok(())
	}

	pub async fn install_bytes(&self, bytes: Vec<u8>) -> Result<()> {
		let url = Url::parse("gramax://dummy-update").unwrap();
		let release = inner::RemoteRelease {
			version: semver::Version::new(0, 0, 0),
			notes: None,
			pub_date: None,
			data: inner::RemoteReleaseInner::Dynamic(inner::ReleaseManifestPlatform {
				url: url.clone(),
				signature: "".into(),
			}),
		};

		let update = self.inner.lock().await.update_from_release(&release, &url, "")?;
		info!(target: TAG, "installing update picked by hand");

		self.app.save_windows()?;
		self.run_logged_install("from-file", &update.current_version, None, || update.install_unverified(bytes))?;
		std::env::set_var("UPDATE_INSTALLED", update.version);
		restart(&self.app.env());
	}

	fn install_inner(&self, update: inner::Update, bytes: Vec<u8>) -> Result<()> {
		info!(target: TAG, "installing update: {} -> {}", update.current_version, update.version);

		self.app.save_windows()?;
		self.run_logged_install("interactive", &update.current_version, Some(&update.version), || update.install(bytes))?;
		std::env::set_var("UPDATE_INSTALLED", update.version);
		restart(&self.app.env());
	}

	fn run_logged_install(&self, mode: &str, from: &str, to: Option<&str>, install: impl FnOnce() -> inner::Result<()>) -> Result<()> {
		let attempt = gramax_opentelemetry::updater_log::new_attempt_id(std::time::SystemTime::now(), std::process::id());
		let target = to.map_or_else(|| format!("from={from}"), |to| format!("from={from} to={to}"));
		let target = format!("{target} attempt={attempt}");
		crate::logging::log_updater_event(&self.app, &format!("install start mode={mode} {target}"));
		#[cfg(windows)]
		crate::logging::hand_attempt_to_installer(&self.app, &attempt);
		crate::logging::flush_log_writer();
		if let Err(err) = install() {
			#[cfg(windows)]
			crate::logging::withdraw_attempt_from_installer(&self.app);
			crate::logging::log_updater_event(&self.app, &format!("install failed mode={mode} {target} error={err}"));
			crate::logging::flush_log_writer();
			return Err(err.into());
		}
		// On Windows install() exits the process once the installer starts: there the outcome is in updater-installer.log.
		crate::logging::log_updater_event(&self.app, &format!("install done mode={mode} {target}"));
		crate::logging::flush_log_writer();
		Ok(())
	}

	/// A downloaded hotfix goes in as the app quits; a release waits for the user's click.
	#[instrument(skip(self))]
	pub fn install_on_exit(&self) {
		let Ok(mut ready_update) = self.ready_update.try_lock() else {
			info!(target: TAG, "update is still downloading; skip install on exit");
			return;
		};
		let failed = self.failed_version();
		let Some(ready) = ready_update.take_if(|ready| installs_quietly(ready.kind, silent_install_supported(), &ready.version, failed.as_ref())) else {
			return;
		};

		if let Err(err) = self.install_quietly(&ready) {
			error!(target: TAG, "failed to install update on exit: {err}");
		}
	}

	fn install_quietly(&self, ready: &ReadyUpdate) -> Result<()> {
		let update = &ready.update;
		let lock_path = self.lock_path()?;
		if !UpdatingLock::read(&lock_path).allows_install_of(&ready.version) {
			info!(target: TAG, "an earlier install of {} did not go through; the next launch reports it", ready.version);
			crate::logging::log_updater_event(
				&self.app,
				&format!("install skipped mode=on-exit to={} reason=previous-lock", ready.version),
			);
			return Ok(());
		}

		info!(target: TAG, "installing update on exit: {} -> {}", update.current_version, update.version);
		UpdatingLock::new(update.current_version.parse()?, ready.version.clone()).write(&lock_path)?;
		self.run_logged_install("on-exit", &update.current_version, Some(&update.version), || {
			update.install_in_background(&ready.bytes)
		})?;
		UpdatingLock::remove(&lock_path)?;
		Ok(())
	}

	fn failed_version(&self) -> Option<semver::Version> {
		UpdatingLock::read(&self.lock_path().ok()?).failed_version()
	}

	fn lock_path(&self) -> Result<PathBuf> {
		Ok(lock_path(&self.app)?)
	}

	async fn try_setup_ges_version_header(&self) -> Result<()> {
		let maybe_enterprise_version = if follows_ges_version(&self.configured_endpoints()) {
			resolve_enterprise_version(&self.app).await?
		} else {
			None
		};

		let mut updater = self.inner.lock().await;
		if let Some(version) = maybe_enterprise_version {
			updater.header(HeaderName::from_static("x-gx-desired-app-version"), version.to_string().parse()?);
		} else {
			updater.remove_header(HeaderName::from_static("x-gx-desired-app-version"));
		}

		Ok(())
	}

	fn configured_endpoints(&self) -> Vec<&str> {
		let endpoints = self.app.config().plugins.0.get("updater").and_then(|updater| updater.get("endpoints"));
		endpoints
			.and_then(|endpoints| endpoints.as_array())
			.map_or_else(Vec::new, |endpoints| endpoints.iter().filter_map(|endpoint| endpoint.as_str()).collect())
	}

	fn span_add_endpoints(&self) {
		let endpoints = self.configured_endpoints();

		if let [endpoint] = endpoints.as_slice() {
			tracing::Span::current().set_attribute("endpoint", endpoint.to_string());
			return;
		}

		for (index, endpoint) in endpoints.iter().enumerate() {
			tracing::Span::current().set_attribute(format!("endpoint.{}", index), endpoint.to_string());
		}
	}
}

#[command(async)]
pub fn restart_app<R: Runtime>(window: Window<R>) {
	window.app_handle().save_windows().unwrap();
	crate::logging::flush_log_writer();
	restart(&window.app_handle().env());
}

#[instrument(skip(app))]
#[command(async)]
pub async fn update_check<R: Runtime>(app: AppHandle<R>, manual: bool) -> Result<UpdateCheckOutcome> {
	let request = if manual { CheckRequest::Manual } else { CheckRequest::Background };
	app.updater()?.check(request).await.inspect_err(|e| _ = emit_error(app, e))
}

/// A window asks on mount: the timer may have downloaded an update while no window was open, and
/// then `update:ready` went to nobody.
#[instrument(skip(app))]
#[command]
pub fn update_is_ready<R: Runtime>(app: AppHandle<R>) -> bool {
	app.updater().is_ok_and(|updater| updater.is_ready())
}

#[instrument(skip(app))]
#[command]
pub fn update_take_startup_error<R: Runtime>(app: AppHandle<R>) -> Option<UpdaterError> {
	app.try_state::<StartupError>().and_then(|error| error.0.lock().unwrap().take())
}

#[instrument(skip(app))]
#[command(async)]
pub fn update_install<R: Runtime>(app: AppHandle<R>) -> Result<()> {
	app.updater()?.install().inspect_err(|e| _ = emit_error(app, e))
}

#[instrument(skip(app))]
#[command(async)]
pub async fn update_reset_bytes<R: Runtime>(app: AppHandle<R>) -> Result<()> {
	app.updater()?.ready_update.lock().await.take();
	Ok(())
}

#[instrument(skip(app))]
#[command]
pub fn update_cache_clear<R: Runtime>(app: AppHandle<R>) -> Result<()> {
	app.updater()?.cache.clear().map_err(Into::into)
}

#[instrument(skip(app))]
#[command(async)]
pub async fn update_install_by_path<R: Runtime>(app: AppHandle<R>) -> Result<()> {
	let updates_dir = app.updater()?.cache.cached_updates_dir()?;
	std::fs::create_dir_all(&updates_dir)?;

	let Some(path) = app
		.dialog()
		.file()
		.add_filter("Gramax Update", &["tar.gz", "gz", "exe"])
		.set_directory(updates_dir)
		.blocking_pick_file()
		.map(|p| p.simplified().into_path().expect("invalid path"))
	else {
		info!(target: TAG, "no file selected");
		return Ok(());
	};

	info!(target: TAG, "selected file: {}", path.display());
	let bytes = std::fs::read(path)?;
	app.updater()?.install_bytes(bytes).await?;
	Ok(())
}

impl<R: Runtime> UpdaterExt<R> for AppHandle<R> {
	fn updater_init(&self) -> Result<()> {
		let updater = Updater::new(self.clone())?;
		self.manage(updater);
		Ok(())
	}

	fn updater(&self) -> Result<State<'_, Updater<R>>> {
		self.try_state::<Updater<R>>().ok_or(UpdaterError::Unavailable)
	}
}

/// An artifact is signed with its build's own version (`2026.10.10-win.250`), the server announces it without the
/// platform tag (`2026.10.10-250`). The tag has to be this build's, or another platform's artifact would pass.
fn is_same_release(own: &semver::Version, signed: &str, announced: &str) -> bool {
	if signed == announced {
		return true;
	}
	let (Ok(signed), Ok(announced)) = (signed.parse::<semver::Version>(), announced.parse()) else {
		return false;
	};
	let own_platform = platform_tag(own);
	(own_platform.is_none() || own_platform == platform_tag(&signed)) && !versions_differ(signed, announced)
}

fn platform_tag(version: &semver::Version) -> Option<&str> {
	version.pre.split_once('.').map(|(tag, _)| tag)
}

fn lock_path<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<PathBuf> {
	Ok(app.path().app_data_dir()?.join(".updating"))
}

/// The outcome of the last install on exit, kept until the first window asks for it.
struct StartupError(std::sync::Mutex<Option<UpdaterError>>);

/// Runs before any window opens: a window asks for the error once it is up and listening.
#[instrument(skip(app))]
pub fn check_last_install<R: Runtime>(app: &AppHandle<R>) {
	crate::logging::log_updater_event(app, &format!("startup version={}", app.package_info().version));
	let error = report_last_install(app)
		.inspect_err(|err| error!(target: TAG, "failed to check the last install on exit: {err}"))
		.unwrap_or_default();
	app.manage(StartupError(std::sync::Mutex::new(error)));
}

fn report_last_install<R: Runtime>(app: &AppHandle<R>) -> Result<Option<UpdaterError>> {
	let path = lock_path(app)?;
	let current = &app.package_info().version;
	match lock::launch_action(UpdatingLock::read(&path), current) {
		LaunchAction::None => Ok(None),
		LaunchAction::Clear => {
			crate::logging::log_updater_event(app, &format!("last-install cleared running={current}"));
			UpdatingLock::remove(&path)?;
			Ok(None)
		}
		LaunchAction::Report(lock) => {
			error!(target: TAG, "the install of {} on exit did not go through", lock.to);
			crate::logging::log_updater_event(app, &format!("last-install failed from={} to={} running={current}", lock.from, lock.to));
			lock.write(&path)?;
			Ok(Some(UpdaterError::NotInstalled))
		}
	}
}

/// The app's own version carries a platform tag (`2026.10.10-win.250`) the release on the server does not (`2026.10.10-250`).
/// Linux puts the pair into build metadata (`2026.10.21+linux.486`), because a pre-release hyphen is not a valid rpm version.
fn versions_differ(prev: semver::Version, version: semver::Version) -> bool {
	let platform_and_counter = if prev.pre.is_empty() { prev.build.as_str() } else { prev.pre.as_str() };
	let pre = semver::Prerelease::new(platform_and_counter.split_once('.').unwrap_or_default().1).unwrap();
	version
		.cmp(&semver::Version {
			pre,
			build: semver::BuildMetadata::EMPTY,
			..prev
		})
		.is_ne()
}

/// A quiet install must not ask for a password: on exit there is no one to ask.
fn silent_install_supported() -> bool {
	#[cfg(target_os = "macos")]
	return app_bundle_replaceable();

	#[cfg(target_os = "linux")]
	return !matches!(
		tauri::utils::platform::bundle_type(),
		Some(tauri::utils::config::BundleType::Deb | tauri::utils::config::BundleType::Rpm)
	);

	#[cfg(target_os = "windows")]
	return true;
}

/// Without write access the plugin asks for an admin password through AppleScript — a prompt nobody expects
/// from an app that is quitting. Moving the bundle out of its folder rewrites its `..`, so the bundle has to be
/// the user's own as well as its folder writable.
#[cfg(target_os = "macos")]
fn app_bundle_replaceable() -> bool {
	use std::os::unix::fs::MetadataExt;

	let Some(bundle) = tauri::utils::platform::current_exe()
		.ok()
		.and_then(|exe| exe.ancestors().nth(3).map(std::path::Path::to_path_buf))
	else {
		return false;
	};
	let Some(folder) = bundle.parent() else {
		return false;
	};

	let probe = folder.join(".gramax-update-probe");
	let Ok(user) = std::fs::File::create(&probe).and_then(|file| file.metadata()).map(|meta| meta.uid()) else {
		return false;
	};
	_ = std::fs::remove_file(&probe);

	std::fs::metadata(&bundle).is_ok_and(|meta| meta.uid() == user && meta.mode() & 0o200 != 0)
}

/// Goes on the span of whoever asked for the check, so a slow check in the log names the slow step.
fn record_phase(phase: &str, started: Instant) {
	tracing::Span::current().set_attribute(format!("update.{phase}_ms"), started.elapsed().as_millis() as i64);
}

fn emit_error<R: Runtime>(app: AppHandle<R>, e: &UpdaterError) -> Result<()> {
	if let UpdaterError::Reqwest(ref e) = e {
		if e.is_connect() {
			#[cfg(not(debug_assertions))]
			error!(target: TAG, "failed to connect to the updater server: {:#?}", e);
			return Ok(());
		}
	};

	app.emit("update:error", e)?;
	Ok(())
}

/// Only the `prod` channel carries the release lines a GES version points at. Asked with that version, the `dev` and
/// `test` channels resolve it to an old nightly (a downgrade) or to nothing (404), so those builds skip the header.
fn follows_ges_version(endpoints: &[&str]) -> bool {
	const RELEASE_CHANNEL: &str = "prod";

	!endpoints.is_empty()
		&& endpoints
			.iter()
			.all(|endpoint| endpoint_channel(endpoint).as_deref() == Some(RELEASE_CHANNEL))
}

fn endpoint_channel(endpoint: &str) -> Option<String> {
	let url = Url::parse(endpoint).ok()?;
	let channel = url.query_pairs().find(|(key, _)| key == "channel")?.1.into_owned();
	Some(channel)
}

async fn resolve_enterprise_version<R: Runtime>(app: &AppHandle<R>) -> std::result::Result<Option<semver::Version>, UpdaterError> {
	#[derive(serde::Deserialize)]
	#[serde(rename_all = "camelCase")]
	struct Config {
		ges_url: Url,
	}

	let path = app.path().app_data_dir()?.join("config.yaml");

	if !path.exists() {
		return Ok(None);
	}

	let Ok(config) =
		serde_yml::from_str::<Config>(&std::fs::read_to_string(path)?).inspect_err(|e| warn!(target: TAG, "failed to parse config: {}", e))
	else {
		return Ok(None);
	};

	let mut url = config.ges_url;
	url.path_segments_mut().unwrap().push("enterprise");

	let res = reqwest::Client::builder()
		.timeout(ENTERPRISE_VERSION_TIMEOUT)
		.build()?
		.head(url)
		.send()
		.await?;

	let ver = res
		.headers()
		.get("x-ges-version")
		.and_then(|v| v.to_str().ok())
		.map(semver::Version::parse)
		.transpose()?;

	Ok(ver)
}

#[cfg(test)]
mod tests {
	use super::*;

	fn kind(current: &str, new: &str) -> UpdateKind {
		UpdateKind::of(&current.parse().unwrap(), &new.parse().unwrap())
	}

	#[test]
	fn a_build_of_the_same_release_is_a_hotfix() {
		assert_eq!(kind("2026.9.3", "2026.9.4"), UpdateKind::Hotfix);
	}

	#[test]
	fn a_new_release_month_is_a_release() {
		assert_eq!(kind("2026.9.4", "2026.10.0"), UpdateKind::Release);
		assert_eq!(kind("2026.8.2", "2026.10.1"), UpdateKind::Release);
	}

	#[test]
	fn a_background_check_keeps_a_quiet_install_unannounced() {
		assert!(!CheckRequest::Background.announces(true));
		assert!(CheckRequest::Background.announces(false));
		assert!(CheckRequest::Background.emits_events());
	}

	#[test]
	fn a_check_the_user_asked_for_announces_any_update() {
		assert!(CheckRequest::Manual.announces(true));
		assert!(CheckRequest::Manual.emits_events());
		assert!(CheckRequest::Menu.announces(true));
		assert!(!CheckRequest::Menu.emits_events());
	}

	fn quiet(kind: UpdateKind, quiet_install_possible: bool, failed: Option<&str>) -> bool {
		let failed = failed.map(|v| v.parse().unwrap());
		installs_quietly(kind, quiet_install_possible, &"2026.9.4".parse().unwrap(), failed.as_ref())
	}

	#[test]
	fn only_a_hotfix_is_installed_quietly() {
		assert!(quiet(UpdateKind::Hotfix, true, None));
		assert!(!quiet(UpdateKind::Release, true, None));
	}

	#[test]
	fn an_install_that_would_ask_for_a_password_is_not_quiet() {
		assert!(!quiet(UpdateKind::Hotfix, false, None));
	}

	#[test]
	fn a_version_that_failed_to_install_is_not_tried_quietly_again() {
		assert!(!quiet(UpdateKind::Hotfix, true, Some("2026.9.4")));
		assert!(quiet(UpdateKind::Hotfix, true, Some("2026.9.3")));
	}

	#[test]
	fn a_signature_for_this_platforms_build_matches_the_announced_release() {
		let win: semver::Version = "2026.10.9-win.249".parse().unwrap();
		let silicon: semver::Version = "2026.10.9-mac-silicon.249".parse().unwrap();
		assert!(is_same_release(&win, "2026.10.10-win.250", "2026.10.10-250"));
		assert!(is_same_release(&silicon, "2026.10.10-mac-silicon.250", "2026.10.10-250"));
		assert!(!is_same_release(&win, "2026.10.9-win.249", "2026.10.10-250"));
		assert!(!is_same_release(&win, "2026.10.10-win.250", "2026.10.10-251"));
	}

	#[test]
	fn another_platforms_build_of_the_same_release_does_not_match() {
		let silicon: semver::Version = "2026.10.9-mac-silicon.249".parse().unwrap();
		assert!(!is_same_release(&silicon, "2026.10.10-mac-intel.250", "2026.10.10-250"));
	}

	#[test]
	fn a_signature_spelled_like_the_announcement_matches() {
		let win: semver::Version = "2026.10.9-win.249".parse().unwrap();
		assert!(is_same_release(&win, "2026.10.10-250", "2026.10.10-250"));
		let untagged: semver::Version = "0.0.0".parse().unwrap();
		assert!(is_same_release(&untagged, "2026.10.10-win.250", "2026.10.10-250"));
	}

	#[test]
	fn two_server_versions_are_compared_as_they_are() {
		let build: semver::Version = "2026.10.10-250".parse().unwrap();
		assert_eq!(build, "2026.10.10-250".parse().unwrap());
		assert!(!versions_differ("2026.10.10-win.250".parse().unwrap(), build));
	}

	#[test]
	fn a_release_build_follows_the_ges_version() {
		assert!(follows_ges_version(&["https://gram.ax/apps/darwin-aarch64/updates?channel=prod"]));
	}

	#[test]
	fn a_nightly_build_ignores_the_ges_version() {
		assert!(!follows_ges_version(&["https://develop.gram.ax/apps/darwin-aarch64/updates?channel=dev"]));
	}

	#[test]
	fn a_test_build_ignores_the_ges_version() {
		assert!(!follows_ges_version(&[
			"https://develop.gram.ax/apps/darwin-aarch64/updates?channel=test"
		]));
	}

	#[test]
	fn the_default_local_endpoint_ignores_the_ges_version() {
		assert!(!follows_ges_version(&["http://localhost:3001/darwin-aarch64/updates?channel=dev"]));
	}

	#[test]
	fn a_channel_in_the_host_or_path_does_not_make_a_release() {
		assert!(!follows_ges_version(&["https://prod.gram.ax/apps/prod/updates?channel=dev"]));
	}

	#[test]
	fn the_channel_is_found_among_other_query_params() {
		assert!(follows_ges_version(&[
			"https://gram.ax/apps/linux-x86_64/updates?package=deb&channel=prod"
		]));
	}

	#[test]
	fn an_endpoint_without_a_channel_ignores_the_ges_version() {
		assert!(!follows_ges_version(&["https://gram.ax/apps/darwin-aarch64/updates"]));
	}

	#[test]
	fn a_build_without_endpoints_ignores_the_ges_version() {
		assert!(!follows_ges_version(&[]));
	}

	#[test]
	fn every_endpoint_has_to_be_a_release_one() {
		let release = "https://gram.ax/apps/darwin-aarch64/updates?channel=prod";
		let nightly = "https://develop.gram.ax/apps/darwin-aarch64/updates?channel=dev";
		assert!(follows_ges_version(&[release, release]));
		assert!(!follows_ges_version(&[release, nightly]));
	}

	fn differs(installed: &str, published: &str) -> bool {
		versions_differ(installed.parse().unwrap(), published.parse().unwrap())
	}

	#[test]
	fn same_build_is_not_an_update_whatever_the_platform_form() {
		assert!(!differs("2026.10.21-darwin.486", "2026.10.21-486"));
		assert!(!differs("2026.10.21+linux.486", "2026.10.21-486"));
	}

	#[test]
	fn another_build_is_an_update() {
		assert!(differs("2026.10.21-darwin.486", "2026.10.21-490"));
		assert!(differs("2026.10.21+linux.486", "2026.10.21-490"));
		assert!(differs("2026.10.21+linux.486", "2026.10.22-486"));
	}
}
