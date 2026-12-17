pub mod app;
pub mod device;

use std::hash::DefaultHasher;
use std::hash::Hash;
use std::hash::Hasher;
use std::panic::PanicHookInfo;

use serde::Deserialize;
use serde::Serialize;

use app::BugsnagApp;
use device::BugsnagDevice;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BugsnagNotifier {
	pub(crate) name: String,
	pub(crate) version: String,
	pub(crate) url: String,
	pub(crate) dependencies: Vec<()>,
}

impl Default for BugsnagNotifier {
	fn default() -> Self {
		Self {
			name: "gramax-bugsnag-rs".to_string(),
			version: env!("CARGO_PKG_VERSION").to_string(),
			url: "https://gram.ax".to_string(),
			dependencies: Default::default(),
		}
	}
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BugsnagEvent {
	pub(crate) exceptions: Vec<BugsnagException>,
	pub(crate) grouping_hash: String,
	pub(crate) context: String,
	pub(crate) unhandled: bool,
	pub(crate) severity: String,
	pub(crate) app: BugsnagApp,
	pub(crate) device: BugsnagDevice,
}

#[derive(Serialize, Deserialize, Hash, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BugsnagException {
	pub(crate) error_class: String,
	pub(crate) message: Option<String>,
	pub(crate) stacktrace: Vec<Frame>,
}

#[derive(Serialize, Deserialize, Hash, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
	pub(crate) file: String,
	pub(crate) line_number: u32,
	pub(crate) column_number: u32,
	pub(crate) method: String,
	pub(crate) in_project: bool,
}

impl BugsnagException {
	pub fn new(where_occured: String) -> Self {
		Self {
			error_class: where_occured,
			message: None,
			stacktrace: collect_stacktrace(),
		}
	}

	pub fn with_message(mut self, message: String) -> Self {
		self.message.replace(message);
		self
	}

	pub fn uid(&self) -> u64 {
		let mut hash = DefaultHasher::new();
		self.hash(&mut hash);
		hash.finish()
	}
}

impl From<&PanicHookInfo<'_>> for BugsnagException {
	fn from(panic_info: &PanicHookInfo) -> Self {
		let payload = panic_info.payload();
		let exception = BugsnagException::new("Thread panicked".to_string());

		if let Some(payload) = payload.downcast_ref::<String>() {
			exception.with_message(payload.to_owned())
		} else if let Some(payload) = payload.downcast_ref::<&'_ str>() {
			exception.with_message(payload.to_string())
		} else {
			exception
		}
	}
}

/// One panic is one error in Bugsnag, whichever build, machine or moment it came from: the key is where it panicked
/// and the calls that led there. The message is left out, as it carries values of the moment (a window id, a path),
/// and so are what differs between builds: the build folder in the paths and the crate hashes in the symbols.
pub(crate) fn panic_grouping_uid(location: &str, stacktrace: &[Frame]) -> u64 {
	// The frames above the last `panicking` one are the hook and the panic machinery, the same for every panic.
	let calls = stacktrace
		.iter()
		.rposition(|frame| frame.method.contains("::panicking::"))
		.map_or(stacktrace, |last| &stacktrace[last + 1..]);

	let mut hash = DefaultHasher::new();
	source_path(location).hash(&mut hash);
	for frame in calls.iter().take(GROUPING_FRAMES) {
		without_crate_hashes(&frame.method).hash(&mut hash);
	}
	hash.finish()
}

const GROUPING_FRAMES: usize = 5;

/// `path` from the crate it belongs to: a dependency from its folder in the registry, a workspace file from the
/// workspace root.
fn source_path(path: &str) -> String {
	let path = path.replace('\\', "/");
	if let Some((_, in_registry)) = path.split_once("/registry/src/") {
		return in_registry.split_once('/').map_or(in_registry, |(_index, in_crate)| in_crate).to_string();
	}
	let workspace = env!("CARGO_WORKSPACE_DIR").replace('\\', "/");
	path.strip_prefix(workspace.as_str()).unwrap_or(&path).trim_start_matches('/').to_string()
}

/// A symbol without the hashes a build gives its crates: `tao[f254c8c5]::app_state` (v0) and `run::h0123…` (legacy).
fn without_crate_hashes(symbol: &str) -> String {
	let mut out = String::with_capacity(symbol.len());
	let mut rest = symbol;
	while let Some(open) = rest.find('[') {
		out.push_str(&rest[..open]);
		let after = &rest[open + 1..];
		match after.find(']') {
			Some(close) if close > 0 && after[..close].bytes().all(|b| b.is_ascii_hexdigit()) => rest = &after[close + 1..],
			_ => {
				out.push('[');
				rest = after;
			}
		}
	}
	out.push_str(rest);

	match out.rsplit_once("::h") {
		Some((symbol, hash)) if hash.len() == 16 && hash.bytes().all(|b| b.is_ascii_hexdigit()) => symbol.to_string(),
		_ => out,
	}
}

impl From<&backtrace::Symbol> for Frame {
	fn from(trace: &backtrace::Symbol) -> Self {
		let search_in = env!("CARGO_WORKSPACE_DIR");
		let exclude_self = env!("CARGO_MANIFEST_DIR");

		let file = trace.filename().and_then(|p| p.to_str()).unwrap_or("unknown file").to_string();
		let line_number = trace.lineno().unwrap_or(0);
		let column_number = trace.colno().unwrap_or(0);
		let method = trace.name().map(|name| name.to_string()).unwrap_or_else(|| "unknown".to_string());
		let in_project = file.starts_with(search_in) && !file.starts_with(exclude_self);

		Frame {
			file,
			method,
			line_number,
			column_number,
			in_project,
		}
	}
}

fn collect_stacktrace() -> Vec<Frame> {
	let mut frames = vec![];

	backtrace::trace(|frame| {
		backtrace::resolve(frame.ip(), |symbol| frames.push(Frame::from(symbol)));
		true
	});

	frames
}

#[cfg(test)]
mod tests {
	use super::*;

	fn frame(method: &str) -> Frame {
		Frame {
			file: "unknown file".to_string(),
			line_number: 0,
			column_number: 0,
			method: method.to_string(),
			in_project: false,
		}
	}

	/// The stack of the panic in `show_after_restored_zoom`, as one build reported it.
	fn stack(build: &str) -> Vec<Frame> {
		[
			"<bugsnag[{b}]::BugsnagNotificationBuilder>::from_panic",
			"gramax[{b}]::error::setup_bugsnag_and_panic_hook::{closure#0}",
			"std[{b}]::panicking::panic_with_hook",
			"__rustc[{b}]::rust_begin_unwind",
			"core[{b}]::panicking::panic_fmt",
			"<tao[{b}]::platform_impl::platform::app_state::AppState>::queue_event",
			"tao[{b}]::platform_impl::platform::window_delegate::window_did_resign_key",
			"gramax[{b}]::platform::desktop::init::show_after_restored_zoom::<tauri_runtime_wry[{b}]::Wry<tauri[{b}]::EventLoopMessage>>",
		]
		.iter()
		.map(|method| frame(&method.replace("{b}", build)))
		.collect()
	}

	const TAO: &str = "/.cargo/registry/src/index.crates.io-1949cf8c6b5b557f/tao-0.37.1/src/platform_impl/macos/app_state.rs:372:7";

	#[test]
	fn one_panic_is_one_group_across_builds_and_runners() {
		let first = panic_grouping_uid(&format!("/Users/builder/builds/uhrDYBvm/0/ics/doc-reader{TAO}"), &stack("1eb349d6"));
		let second = panic_grouping_uid(&format!("/Users/builder/builds/aB3dEf9h/1/ics/doc-reader{TAO}"), &stack("77aa0c3f"));

		assert_eq!(first, second);
	}

	#[test]
	fn the_same_place_reached_from_elsewhere_is_another_group() {
		let mut other_caller = stack("1eb349d6");
		other_caller.last_mut().unwrap().method = "gramax[1eb349d6]::platform::desktop::menu::handle".to_string();

		assert_ne!(panic_grouping_uid(TAO, &stack("1eb349d6")), panic_grouping_uid(TAO, &other_caller));
	}

	#[test]
	fn crate_hashes_go_and_the_rest_of_a_symbol_stays() {
		assert_eq!(
			without_crate_hashes("<tao[f254c8c503680cb]::AppState>::queue_event"),
			"<tao::AppState>::queue_event"
		);
		assert_eq!(without_crate_hashes("gramax::run::h0123456789abcdef"), "gramax::run");
		assert_eq!(without_crate_hashes("<[u8] as Debug>::fmt"), "<[u8] as Debug>::fmt");
	}
}
