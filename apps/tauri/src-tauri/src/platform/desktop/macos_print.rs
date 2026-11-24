use std::cell::OnceCell;
use std::ffi::c_void;
use std::path::Path;

use objc2::rc::Retained;
use objc2::runtime::{Bool, NSObject};
use objc2::{define_class, msg_send, sel, AnyThread};
use objc2_app_kit::{NSPrintCancelJob, NSPrintInfo, NSPrintJobSavingURL, NSPrintOperation, NSPrintSaveJob, NSWindow};
use objc2_foundation::{NSCopying, NSSize, NSString, NSURL};
use objc2_web_kit::WKWebView;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrintOutcome {
	Printed,
	Cancelled,
	Failed,
}

type Done = Box<dyn FnOnce(PrintOutcome) + Send>;

/// Runs `operation` the way Wry prints — the panel as a sheet on `window`, pages rendered on a separate thread —
/// and calls `done` once the operation is over: the pages are already with the printer or in the PDF file.
///
/// Not `runOperation()`: WKWebView cannot render print pages on the main thread, so the panel previews the
/// document and the job itself comes out blank (gram-ax/gramax#981).
pub fn run_print_operation(operation: &NSPrintOperation, window: &NSWindow, done: impl FnOnce(PrintOutcome) + Send + 'static) {
	let done: Box<Done> = Box::new(Box::new(done));
	operation.setCanSpawnSeparateThread(true);
	let delegate = delegate();

	unsafe {
		operation.runOperationModalForWindow_delegate_didRunSelector_contextInfo(
			window,
			Some(&delegate),
			Some(sel!(printOperationDidRun:success:contextInfo:)),
			Box::into_raw(done).cast(),
		);
	}
}

/// Writes the print rendition of `webview` to the PDF file at `path` — A4, no margins, no print panel — and calls
/// `done` once the file is written.
pub fn save_pdf(webview: &WKWebView, window: &NSWindow, path: &Path, done: impl FnOnce(PrintOutcome) + Send + 'static) {
	let print_info = NSPrintInfo::sharedPrintInfo().copy();
	print_info.setPaperSize(A4);
	print_info.setTopMargin(0.0);
	print_info.setRightMargin(0.0);
	print_info.setBottomMargin(0.0);
	print_info.setLeftMargin(0.0);
	unsafe {
		print_info.setJobDisposition(NSPrintSaveJob);
		print_info
			.dictionary()
			.insert(NSPrintJobSavingURL, &NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy())));
	}

	let operation = unsafe { webview.printOperationWithPrintInfo(&print_info) };
	operation.setShowsPrintPanel(false);
	operation.setShowsProgressPanel(false);
	run_print_operation(&operation, window, done);
}

/// 210 × 297 mm in PostScript points.
const A4: NSSize = NSSize::new(595.28, 841.89);

define_class!(
	#[unsafe(super(NSObject))]
	#[name = "GramaxPrintOperationDelegate"]
	struct PrintOperationDelegate;

	impl PrintOperationDelegate {
		// Sent on the printing thread once the job is done, on the main thread when the panel was cancelled.
		#[unsafe(method(printOperationDidRun:success:contextInfo:))]
		fn did_run(&self, operation: &NSPrintOperation, success: Bool, context: *mut c_void) {
			let done = unsafe { Box::from_raw(context.cast::<Done>()) };
			let cancelled = operation.printInfo().jobDisposition().isEqualToString(unsafe { NSPrintCancelJob });
			done(match (success.as_bool(), cancelled) {
				(true, _) => PrintOutcome::Printed,
				(false, true) => PrintOutcome::Cancelled,
				(false, false) => PrintOutcome::Failed,
			});
		}
	}
);

fn delegate() -> Retained<PrintOperationDelegate> {
	// The print operation does not retain its delegate, so one outlives every operation.
	thread_local! {
		static DELEGATE: OnceCell<Retained<PrintOperationDelegate>> = const { OnceCell::new() };
	}

	DELEGATE.with(|delegate| {
		delegate
			.get_or_init(|| unsafe { msg_send![PrintOperationDelegate::alloc(), init] })
			.clone()
	})
}
