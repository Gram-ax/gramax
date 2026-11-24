use std::borrow::Cow;
use std::future::Future;
use std::time::Duration;

use opentelemetry::trace::Status;
use tauri::menu::MenuItem;
use tauri::*;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_dialog::MessageDialogButtons;
use tauri_plugin_dialog::MessageDialogKind;
use tracing_opentelemetry::OpenTelemetrySpanExt;

use crate::shared::AppHandleExt;
use crate::updater::UpdaterExt as _;

use crate::platform::menu::search_menu;
use crate::platform::menu::MenuItemId;

const TAG: &str = "legacy-updater";

const PROGRESS_INTERVAL: Duration = Duration::from_millis(500);

pub trait LegacyUpdaterBuilder<R: Runtime> {
	fn setup_legacy_updater(&self) -> tauri::Result<()>;
}

impl<R: Runtime> LegacyUpdaterBuilder<R> for tauri::App<R> {
	fn setup_legacy_updater(&self) -> tauri::Result<()> {
		let updater = Updater::new(self.app_handle().clone());
		self.manage(updater);
		Ok(())
	}
}

pub struct Updater<R: Runtime> {
	app: AppHandle<R>,
}

impl<R: Runtime> Updater<R> {
	pub fn new(app: AppHandle<R>) -> Self {
		Self { app }
	}

	#[instrument(skip(self))]
	pub async fn check_and_ask(&self) -> tauri::Result<()> {
		let menu_item = self.get_menu_item();
		if menu_item.as_ref().is_some_and(|m| !m.is_enabled().unwrap_or(true)) {
			info!(target: TAG, "update check already in progress; skip");
			return Ok(());
		}

		// No updater means the app started from a path tauri will not update in place — a symlinked
		// binary, `/tmp` on macOS among them. Nothing to check against, and the menu item stays enabled.
		let Ok(updater) = self.app.updater() else {
			info!(target: TAG, "updater is unavailable in this session; skip check");
			return Ok(());
		};

		self.set_menu_enabled(menu_item.as_ref(), false)?;
		let result = self
			.show_download_progress(menu_item.as_ref(), &updater, updater.check(super::CheckRequest::Menu))
			.await;
		self.set_menu_enabled(menu_item.as_ref(), true)?;

		let ready = match result {
			Ok(crate::updater::UpdateCheckOutcome::InProgress) => {
				self.set_menu_enabled(menu_item.as_ref(), false)?;
				let ready = updater.announce_after_running_check().await;
				self.set_menu_enabled(menu_item.as_ref(), true)?;
				Ok(ready)
			}
			result => result.map(|_| updater.is_ready()),
		};

		match ready {
			Ok(ready) => {
				if !ready {
					self.show_dialog(
						MessageDialogKind::Info,
						t!("updates.you-have-actual-ver.title"),
						t!("updates.you-have-actual-ver.body"),
						MessageDialogButtons::Ok,
					);
					return Ok(());
				}

				let accepted = self.show_dialog(
					MessageDialogKind::Info,
					t!("updates.new-version.title"),
					t!("updates.new-version.body"),
					MessageDialogButtons::OkCancel,
				);
				if accepted {
					if let Err(err) = updater.install() {
						tracing::Span::current().set_status(Status::Error {
							description: Cow::Owned(err.to_string()),
						});
						if matches!(err, crate::updater::error::UpdaterError::RunFromDmg) {
							self.show_dialog(
								MessageDialogKind::Error,
								t!("updates.dmg-install-error.title"),
								t!("updates.dmg-install-error.body"),
								MessageDialogButtons::Ok,
							);
						} else {
							self.show_dialog(
								MessageDialogKind::Error,
								t!("updates.error-occured"),
								t!("etc.try-later"),
								MessageDialogButtons::Ok,
							);
						}
					}
				}
			}
			Err(err) => {
				tracing::Span::current().set_status(Status::Error {
					description: Cow::Owned(err.to_string()),
				});
				self.show_dialog(
					MessageDialogKind::Error,
					t!("updates.error-occured"),
					t!("etc.try-later"),
					MessageDialogButtons::Ok,
				);
			}
		}

		Ok(())
	}

	/// The check also downloads the update; behind a bare «Checking...» a long download looks like a hang.
	async fn show_download_progress<T>(&self, item: Option<&MenuItem<R>>, updater: &crate::updater::Updater<R>, check: impl Future<Output = T>) -> T {
		let mut check = std::pin::pin!(check);
		let mut shown = None;
		loop {
			if let Ok(done) = tokio::time::timeout(PROGRESS_INTERVAL, check.as_mut()).await {
				return done;
			}

			let Some(item) = item else { continue };
			let percent = updater.download_progress().map(|downloaded| downloaded.percent());
			if percent == shown {
				continue;
			}
			shown = percent;

			let text = match percent {
				Some(Some(percent)) => t!("updates.download-in-progress-percent", percent = percent),
				Some(None) => t!("updates.download-in-progress"),
				None => t!("updates.check-in-progress"),
			};
			_ = item.set_text(text);
		}
	}

	fn show_dialog(&self, kind: MessageDialogKind, title: impl Into<String>, message: impl Into<String>, buttons: MessageDialogButtons) -> bool {
		let dialog = self.app.dialog().message(message.into()).title(title.into()).kind(kind).buttons(buttons);

		let dialog = match self.app.get_focused_or_default_webview() {
			Some(w) => dialog.parent(&w),
			None => dialog,
		};

		dialog.blocking_show()
	}

	fn set_menu_enabled(&self, item: Option<&MenuItem<R>>, enabled: bool) -> tauri::Result<()> {
		let Some(item) = item else { return Ok(()) };

		item.set_enabled(enabled)?;
		if enabled {
			item.set_text(t!("updates.check"))?;
		} else {
			item.set_text(t!("updates.check-in-progress"))?;
		};

		Ok(())
	}

	fn get_menu_item(&self) -> Option<MenuItem<R>> {
		let menu = self.app.menu().or_else(|| self.app.get_focused_webview().and_then(|w| w.menu()))?;
		let item = search_menu(&menu, MenuItemId::CheckUpdate)?;
		item.as_menuitem().cloned()
	}
}
