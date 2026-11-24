use std::os::windows::process::CommandExt;
use std::path::PathBuf;

use tauri::*;
use tauri_otel_context::OtelContext;

#[command(async)]
pub fn show_in_folder(_otel: OtelContext, path: PathBuf) -> Result<()> {
	// Explorer exits with 1 even after it selected the file, so only a failed start is an error.
	// Raw, because Explorer wants the quotes around the path only, not around the whole `/select,` switch.
	std::process::Command::new("explorer")
		.raw_arg(format!("/select,\"{}\"", path.display()))
		.spawn()?;
	Ok(())
}

#[command(async)]
pub async fn save_pdf<R: Runtime>(_otel: OtelContext, window: WebviewWindow<R>, path: PathBuf) -> Result<()> {
	// Two senders: WebView2 reports a written file through the completion handler, a job that never started through the return value.
	let (sender, mut receiver) = tokio::sync::mpsc::unbounded_channel();

	window.with_webview(move |webview| {
		let done = sender.clone();
		let started = windows_print::save_pdf(&webview.controller(), &webview.environment(), &path, move |written| {
			let _ = done.send(written);
		});
		if let Err(error) = started {
			let _ = sender.send(Err(error));
		}
	})?;

	match receiver.recv().await {
		Some(Ok(true)) => Ok(()),
		Some(Ok(false)) => Err(anyhow::anyhow!("WebView2 did not write the pdf").into()),
		Some(Err(error)) => Err(anyhow::Error::from(error).into()),
		None => Err(anyhow::anyhow!("the webview was gone before the pdf was written").into()),
	}
}
