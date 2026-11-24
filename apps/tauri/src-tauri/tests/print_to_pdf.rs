#[cfg(target_os = "macos")]
fn main() {
	macos::main();
}

#[cfg(not(target_os = "macos"))]
fn main() {}

#[cfg(target_os = "macos")]
mod macos {
	use std::path::{Path, PathBuf};
	use std::sync::{Arc, Mutex};
	use std::time::{Duration, Instant};

	use gramax::macos_print_test_support::{run_print_operation, save_pdf, PrintOutcome};
	use objc2::rc::Retained;
	use objc2::{AnyThread, MainThreadMarker, MainThreadOnly};
	use objc2_app_kit::{
		NSApplication, NSApplicationActivationPolicy, NSBackingStoreType, NSEventMask, NSModalResponseCancel, NSPrintInfo, NSWindow, NSWindowStyleMask,
	};
	use objc2_foundation::{NSCopying, NSDate, NSDefaultRunLoopMode, NSPoint, NSRect, NSSize, NSString, NSURL};
	use objc2_pdf_kit::{PDFDisplayBox, PDFDocument};
	use objc2_web_kit::{WKWebView, WKWebViewConfiguration};

	// The copy the paginator lays out is hidden on screen and shown to print media only
	// (core/extensions/print/components/PrintView.tsx).
	const PAGE: &str = r#"<style>
		.print-view { visibility: hidden }
		@media print { .print-view { visibility: visible } .app { display: none } }
	</style>
	<div class="app">Application screen</div>
	<div class="print-view"><h1>Printed article</h1><p>First paragraph of the article.</p></div>"#;

	// runOperation() on the main thread never returns from a panel-less job: it keeps writing pages.
	const DEADLINE: Duration = Duration::from_secs(60);

	pub fn main() {
		let output = tempfile::tempdir().expect("temp dir");
		spawn_watchdog(output.path().to_path_buf());

		let mtm = MainThreadMarker::new().expect("runs on the main thread");
		let app = NSApplication::sharedApplication(mtm);
		app.setActivationPolicy(NSApplicationActivationPolicy::Accessory);
		app.finishLaunching();
		let page = Page::load(mtm, PAGE);

		let (outcome, pdf) = page.save_pdf(&output.path().join("article.pdf"));
		let cancelled = page.cancel_print_panel();

		let results = [
			check(
				"a saved PDF is reported as printed",
				outcome == PrintOutcome::Printed,
				&format!("{outcome:?}"),
			),
			check(
				"the PDF holds the print view, not a blank sheet, by the time the operation reports done",
				pdf.text.contains("Printed article") && !pdf.text.contains("Application screen"),
				&format!("PDF text: {:?}", pdf.text),
			),
			check(
				"the PDF is laid out on A4 sheets",
				(pdf.sheet.width - 595.28).abs() < 1.0 && (pdf.sheet.height - 841.89).abs() < 1.0,
				&format!("sheet: {:?}", pdf.sheet),
			),
			check(
				"cancelling the print panel is reported as cancelled, not as a failure",
				cancelled == PrintOutcome::Cancelled,
				&format!("{cancelled:?}"),
			),
		];

		if results.contains(&false) {
			std::process::exit(1);
		}
	}

	struct Page {
		mtm: MainThreadMarker,
		window: Retained<NSWindow>,
		webview: Retained<WKWebView>,
	}

	impl Page {
		fn load(mtm: MainThreadMarker, html: &str) -> Self {
			let frame = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(900.0, 700.0));
			let window = unsafe {
				NSWindow::initWithContentRect_styleMask_backing_defer(
					NSWindow::alloc(mtm),
					frame,
					NSWindowStyleMask::Titled,
					NSBackingStoreType::Buffered,
					false,
				)
			};
			unsafe { window.setReleasedWhenClosed(false) };

			let configuration = unsafe { WKWebViewConfiguration::new(mtm) };
			let webview = unsafe { WKWebView::initWithFrame_configuration(WKWebView::alloc(mtm), frame, &configuration) };
			window.contentView().expect("content view").addSubview(&webview);
			window.orderFront(None);

			unsafe { webview.loadHTMLString_baseURL(&NSString::from_str(html), None) };
			pump_until(mtm, || unsafe { webview.estimatedProgress() >= 1.0 && !webview.isLoading() });

			Self { mtm, window, webview }
		}

		fn save_pdf(&self, path: &Path) -> (PrintOutcome, PdfFile) {
			// The reader's printer is set to US Letter: the shared print info carries its paper.
			NSPrintInfo::sharedPrintInfo().setPaperSize(NSSize::new(612.0, 792.0));
			let written = path.to_path_buf();
			self.until_done(
				|report| {
					save_pdf(&self.webview, &self.window, path, move |outcome| {
						report((outcome, PdfFile::read(&written)))
					})
				},
				|| {},
			)
		}

		fn cancel_print_panel(&self) -> PrintOutcome {
			let operation = unsafe { self.webview.printOperationWithPrintInfo(&NSPrintInfo::sharedPrintInfo().copy()) };
			operation.setShowsProgressPanel(false);
			self.until_done(
				|report| run_print_operation(&operation, &self.window, report),
				|| self.press_cancel_in_print_panel(),
			)
		}

		fn press_cancel_in_print_panel(&self) {
			pump_until(self.mtm, || self.window.attachedSheet().is_some());
			let panel = self.window.attachedSheet().expect("print panel");
			self.window.endSheet_returnCode(&panel, NSModalResponseCancel);
		}

		fn until_done<T: Send + 'static>(&self, start: impl FnOnce(Box<dyn FnOnce(T) + Send>), while_running: impl FnOnce()) -> T {
			let done = Arc::new(Mutex::new(None));
			let reported = done.clone();
			start(Box::new(move |value| *reported.lock().unwrap() = Some(value)));
			while_running();
			pump_until(self.mtm, || done.lock().unwrap().is_some());
			let value = done.lock().unwrap().take().unwrap();
			value
		}
	}

	struct PdfFile {
		text: String,
		sheet: NSSize,
	}

	impl PdfFile {
		fn read(path: &Path) -> Self {
			let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
			let document = unsafe { PDFDocument::initWithURL(PDFDocument::alloc(), &url) };
			let text = document
				.as_ref()
				.and_then(|document| unsafe { document.string() })
				.map(|text| text.to_string());
			let first_page = document.as_ref().and_then(|document| unsafe { document.pageAtIndex(0) });
			let sheet = first_page.map(|page| unsafe { page.boundsForBox(PDFDisplayBox::MediaBox) }.size);
			Self {
				text: text.unwrap_or_default(),
				sheet: sheet.unwrap_or(NSSize::new(0.0, 0.0)),
			}
		}
	}

	fn pump_until(mtm: MainThreadMarker, mut ready: impl FnMut() -> bool) {
		let app = NSApplication::sharedApplication(mtm);
		while !ready() {
			let until = NSDate::dateWithTimeIntervalSinceNow(0.05);
			let event = unsafe { app.nextEventMatchingMask_untilDate_inMode_dequeue(NSEventMask::Any, Some(&until), NSDefaultRunLoopMode, true) };
			if let Some(event) = event {
				app.sendEvent(&event);
			}
		}
	}

	fn spawn_watchdog(output: PathBuf) {
		let started = Instant::now();
		std::thread::spawn(move || {
			std::thread::sleep(DEADLINE);
			eprintln!("print operation did not finish in {:?}", started.elapsed());
			let _ = std::fs::remove_dir_all(output);
			std::process::exit(1);
		});
	}

	fn check(name: &str, passed: bool, details: &str) -> bool {
		match passed {
			true => println!("test {name} ... ok"),
			false => println!("test {name} ... FAILED\n    {details}"),
		}
		passed
	}
}
