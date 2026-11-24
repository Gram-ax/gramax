#![cfg(desktop)]

mod download;
mod metrics;

pub mod error;
pub mod legacy;
pub mod schedule;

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

#[derive(serde::Serialize, Debug, Clone, Copy)]
#[serde(rename_all = "kebab-case")]
pub enum UpdateCheckOutcome {
	UpToDate,
	UpdateFound,
	InProgress,
}

pub struct Updater<R: Runtime> {
	app: AppHandle<R>,
	inner: Mutex<inner::Updater>,
	cache: UpdateCache<R>,

	ready_update: Mutex<Option<(Vec<u8>, inner::Update)>>,
}

/// An installed app carries its platform before the build counter ("2026.10.21-darwin.486"), and the published
/// version only the counter ("2026.10.21-486"). Linux puts the pair into build metadata ("2026.10.21+linux.486"),
/// because a pre-release hyphen is not a valid rpm version.
fn is_version_differs(prev: semver::Version, version: semver::Version) -> bool {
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

impl<R: Runtime> Updater<R> {
	pub fn new(app: AppHandle<R>) -> Result<Self> {
		use tauri_plugin_updater::UpdaterExt;

		let updater = app.updater_builder().version_comparator(|v, r| is_version_differs(v, r.version));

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
		})
	}

	pub async fn check(&self, silent: bool) -> Result<UpdateCheckOutcome> {
		self.app.update_schedule().record_check(SystemTime::now());
		let result = self.check_and_download(silent).await;
		if result.as_ref().is_err_and(|e| e.is_unreachable()) {
			self.app.update_schedule().record_unreachable(SystemTime::now());
		}
		result
	}

	async fn check_and_download(&self, silent: bool) -> Result<UpdateCheckOutcome> {
		self.span_add_endpoints();

		let Ok(mut update_bytes) = self.ready_update.try_lock() else {
			info!(target: TAG, "update already in progress - tried to lock already locked `update_bytes` mutex; skip check");
			return Ok(UpdateCheckOutcome::InProgress);
		};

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

		match update_bytes.as_ref() {
			Some((_, prev_update)) if is_version_differs(prev_update.version.parse()?, update.version.parse()?) => {
				info!(
					target: TAG,
					current = update.current_version,
					prev = prev_update.version,
					new = update.version,
					"previously cached update differs from the most newest one. downloading again!"
				);
				update_bytes.replace((self.download(&update, silent).await?, update));
			}
			None => {
				info!(target: TAG, current = update.current_version, new = update.version, "update fetched");
				update_bytes.replace((self.download(&update, silent).await?, update));
			}
			_ => {}
		}

		if !silent {
			self.app.emit("update:ready", ())?;
		}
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
		self.ready_update.try_lock().is_ok_and(|g| g.is_some())
	}

	pub fn install(&self) -> Result<()> {
		match self.ready_update.try_lock().map(|mut update_bytes| update_bytes.take()) {
			Ok(Some((bytes, update))) => {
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
		self.install_inner(update, bytes)
	}

	fn install_inner(&self, update: inner::Update, bytes: Vec<u8>) -> Result<()> {
		info!(target: TAG, "installing update: {} -> {}", update.current_version, update.version);

		self.app.save_windows()?;
		update.install(bytes)?;
		std::env::set_var("UPDATE_INSTALLED", update.version);
		restart(&self.app.env());
	}

	async fn try_setup_ges_version_header(&self) -> Result<()> {
		let maybe_enterprise_version = resolve_enterprise_version(&self.app).await?;

		let mut updater = self.inner.lock().await;
		if let Some(version) = maybe_enterprise_version {
			updater.header(HeaderName::from_static("x-gx-desired-app-version"), version.to_string().parse()?);
		} else {
			updater.remove_header(HeaderName::from_static("x-gx-desired-app-version"));
		}

		Ok(())
	}

	fn span_add_endpoints(&self) {
		let Some(updater) = self.app.config().plugins.0.get("updater") else {
			return;
		};

		let Some(endpoints) = updater.get("endpoints") else {
			return;
		};

		let Some(endpoints) = endpoints.as_array() else {
			return;
		};

		if endpoints.len() == 1 {
			let Some(endpoint) = endpoints[0].as_str() else {
				return;
			};
			tracing::Span::current().set_attribute("endpoint", endpoint.to_string());
			return;
		}

		for (index, endpoint) in endpoints.iter().enumerate() {
			let Some(endpoint) = endpoint.as_str() else {
				continue;
			};
			tracing::Span::current().set_attribute(format!("endpoint.{}", index), endpoint.to_string());
		}
	}
}

#[command(async)]
pub fn restart_app<R: Runtime>(window: Window<R>) {
	window.app_handle().save_windows().unwrap();
	restart(&window.app_handle().env());
}

#[instrument(skip(app))]
#[command(async)]
pub async fn update_check<R: Runtime>(app: AppHandle<R>) -> Result<UpdateCheckOutcome> {
	app.updater()?.check(false).await.inspect_err(|e| _ = emit_error(app, e))
}

/// A window asks on mount: the timer may have downloaded an update while no window was open, and
/// then `update:ready` went to nobody.
#[instrument(skip(app))]
#[command]
pub fn update_is_ready<R: Runtime>(app: AppHandle<R>) -> bool {
	app.updater().is_ok_and(|updater| updater.is_ready())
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
	use super::is_version_differs;

	fn differs(installed: &str, published: &str) -> bool {
		is_version_differs(installed.parse().unwrap(), published.parse().unwrap())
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
