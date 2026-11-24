#![cfg(target_os = "windows")]

use std::path::Path;

use webview2_com::Microsoft::Web::WebView2::Win32::{
	ICoreWebView2Controller, ICoreWebView2Environment, ICoreWebView2Environment6, ICoreWebView2_7, COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT,
};
use webview2_com::PrintToPdfCompletedHandler;
use windows_core::{Interface, Result, HSTRING};

// WebView2 print settings take inches and default to US Letter; the paginator lays pages out for A4
// (core/extensions/print/components/PrintView.tsx).
const A4_WIDTH: f64 = 210.0 / 25.4;
const A4_HEIGHT: f64 = 297.0 / 25.4;

/// Writes the page to `path` the way "Save as PDF" in the print dialog does — print media, A4 sheets,
/// no margins — without showing the dialog.
///
/// Call it on the webview's UI thread. `done` runs there later with whether WebView2 wrote the file.
/// If the job cannot start, the error is returned and `done` is never called.
pub fn save_pdf(
	controller: &ICoreWebView2Controller,
	environment: &ICoreWebView2Environment,
	path: &Path,
	done: impl FnOnce(Result<bool>) + 'static,
) -> Result<()> {
	unsafe {
		let webview = controller.CoreWebView2()?.cast::<ICoreWebView2_7>()?;
		let settings = environment.cast::<ICoreWebView2Environment6>()?.CreatePrintSettings()?;
		settings.SetOrientation(COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT)?;
		settings.SetPageWidth(A4_WIDTH)?;
		settings.SetPageHeight(A4_HEIGHT)?;
		// The page box already fills the sheet (`@page { margin: 0 }`); the default adds a centimetre on every side.
		settings.SetMarginTop(0.0)?;
		settings.SetMarginRight(0.0)?;
		settings.SetMarginBottom(0.0)?;
		settings.SetMarginLeft(0.0)?;
		settings.SetShouldPrintHeaderAndFooter(false)?;

		let handler = PrintToPdfCompletedHandler::create(Box::new(move |result, written| {
			done(result.map(|()| written));
			Ok(())
		}));
		webview.PrintToPdf(&HSTRING::from(path), &settings, &handler)
	}
}
