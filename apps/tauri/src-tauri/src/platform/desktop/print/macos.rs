use std::path::PathBuf;

use objc2_app_kit::NSWindow;
use objc2_web_kit::WKWebView;
use tauri::*;
use tauri_otel_context::OtelContext;

use super::super::macos_print::{self, PrintOutcome};

#[command(async)]
pub fn show_in_folder(_otel: OtelContext, path: PathBuf) -> Result<()> {
	let status = std::process::Command::new("open").arg("-R").arg(&path).status()?;
	match status.success() {
		true => Ok(()),
		false => Err(anyhow::anyhow!("open -R {} exited with {status}", path.display()).into()),
	}
}

#[command(async)]
pub async fn save_pdf<R: Runtime>(_otel: OtelContext, window: WebviewWindow<R>, path: PathBuf) -> Result<()> {
	let (sender, receiver) = tokio::sync::oneshot::channel();

	window.with_webview(move |webview| unsafe {
		let ns_window: &NSWindow = &*webview.ns_window().cast();
		let webview: &WKWebView = &*webview.inner().cast();
		macos_print::save_pdf(webview, ns_window, &path, move |outcome| {
			let _ = sender.send(outcome);
		});
	})?;

	match receiver.await.map_err(anyhow::Error::from)? {
		PrintOutcome::Printed => Ok(()),
		outcome => Err(anyhow::anyhow!("pdf was not saved: {outcome:?}").into()),
	}
}
