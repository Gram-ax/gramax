use std::ptr::NonNull;

use block2::RcBlock;
use objc2_app_kit::NSApplicationDidBecomeActiveNotification;
use objc2_foundation::NSNotification;
use objc2_foundation::NSNotificationCenter;
use tauri::*;

use crate::error::ShowError;
use crate::shared::MainWindowBuilder;

/// AppKit sends `RunEvent::Reopen` for a Dock click or a repeated launch but not for ⌘Tab, which only activates the app.
/// Install after the startup windows exist: the app also becomes active at launch.
pub fn open_window_on_activation<R: Runtime>(app: AppHandle<R>) {
	let handler = RcBlock::new(move |_: NonNull<NSNotification>| {
		if super::find_main_window(&app).is_none() {
			_ = MainWindowBuilder::default()
				.build(&app)
				.or_show_with_message(&t!("etc.error.build-window"));
		}
	});

	let observer = unsafe {
		NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
			Some(NSApplicationDidBecomeActiveNotification),
			None,
			None,
			&handler,
		)
	};
	// Installed once for the whole app lifetime.
	std::mem::forget(observer);
}
