use std::ffi::c_void;
use std::ptr::NonNull;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::MainThreadMarker;
use objc2_app_kit::NSEvent;
use objc2_app_kit::NSEventMask;
use objc2_app_kit::NSEventPhase;
use serde::Serialize;
use tauri::*;

const TRACKPAD_SCROLL_EVENT: &str = "trackpad-scroll";

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
enum TrackpadScroll {
	Began,
	Ended,
}

impl TrackpadScroll {
	fn from_phase(phase: NSEventPhase) -> Option<Self> {
		if phase.contains(NSEventPhase::Began) {
			Some(Self::Began)
		} else if phase.intersects(NSEventPhase::Ended | NSEventPhase::Cancelled) {
			Some(Self::Ended)
		} else {
			None
		}
	}
}

/// Tells the webview under the cursor when fingers start and finish a scroll gesture on the trackpad.
/// WebKit drops the zero-delta wheel events that carry these phases before they reach the DOM.
/// A gesture never begins while "Swipe between pages" is off in the system trackpad settings;
/// the setting is read at every gesture, so a change applies without a restart.
pub fn watch_trackpad_scroll<R: Runtime>(app: AppHandle<R>) {
	let handler = RcBlock::new(move |event: NonNull<NSEvent>| -> *mut NSEvent {
		let ns_event = unsafe { event.as_ref() };
		match TrackpadScroll::from_phase(ns_event.phase()) {
			Some(TrackpadScroll::Began) if !NSEvent::isSwipeTrackingFromScrollEventsEnabled() => {}
			Some(scroll) => emit_to_event_window(&app, ns_event, scroll),
			None => {}
		}
		event.as_ptr()
	});

	let monitor = unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::ScrollWheel, &handler) };
	// Installed once for the whole app lifetime.
	std::mem::forget(monitor);
}

fn emit_to_event_window<R: Runtime>(app: &AppHandle<R>, event: &NSEvent, scroll: TrackpadScroll) {
	let Some(mtm) = MainThreadMarker::new() else { return };
	let Some(ns_window) = event.window(mtm) else { return };
	let ns_window = Retained::as_ptr(&ns_window) as *mut c_void;

	let window = app
		.webview_windows()
		.into_values()
		.find(|window| window.ns_window().is_ok_and(|ptr| ptr == ns_window));

	if let Some(window) = window {
		_ = app.emit_to(EventTarget::webview_window(window.label()), TRACKPAD_SCROLL_EVENT, scroll);
	}
}
