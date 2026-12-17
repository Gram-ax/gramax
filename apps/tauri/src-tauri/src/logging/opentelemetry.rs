use std::sync::mpsc;
use std::sync::Mutex;
use std::sync::OnceLock;

use gramax_opentelemetry::OtelSpan;
use opentelemetry_sdk::trace::SdkTracerProvider;
use opentelemetry_sdk::trace::SpanData;
use tauri::*;
use tracing::Subscriber;
use tracing_subscriber::{registry::LookupSpan, Layer};

enum LogMessage {
	SerializedSpan { stderr: String, json: String },
	JsSerializedSpan(Vec<String>),
	Flush(mpsc::SyncSender<()>),
}

#[derive(Clone)]
pub struct LogSender(mpsc::Sender<LogMessage>);

static LOG_SENDER: OnceLock<Mutex<mpsc::Sender<LogMessage>>> = OnceLock::new();

pub fn flush_log_writer() {
	let Some(sender) = LOG_SENDER.get() else { return };
	let (ack, flushed) = mpsc::sync_channel(0);

	{
		let Ok(sender) = sender.lock() else { return };
		if sender.send(LogMessage::Flush(ack)).is_err() {
			return;
		}
	}

	let _ = flushed.recv_timeout(std::time::Duration::from_secs(2));
}

pub fn spawn_log_writer(mut file: super::tracing::RotatingLogFile) -> LogSender {
	let (tx, rx) = mpsc::channel::<LogMessage>();

	std::thread::Builder::new()
		.name("otel-log-writer".into())
		.spawn(move || {
			for msg in rx {
				match msg {
					LogMessage::SerializedSpan { stderr, json } => {
						eprintln!("{stderr}");
						file.write_line(&json);
					}
					LogMessage::JsSerializedSpan(lines) => {
						for json in lines {
							file.write_line(&json);
						}
						// A batch arrives a few times a second, so a crash loses a fraction of a second.
						file.flush();
					}
					LogMessage::Flush(ack) => {
						file.flush();
						let _ = ack.send(());
					}
				}
			}
		})
		.expect("failed to spawn otel-log-writer thread");

	let _ = LOG_SENDER.set(Mutex::new(tx.clone()));

	LogSender(tx)
}

/// Rust spans record paths as they are, and the home directory names the person. JS scrubs its own spans.
fn without_home_dir(json: String) -> String {
	static HOME: OnceLock<Option<String>> = OnceLock::new();
	let home = HOME.get_or_init(|| {
		let home = std::env::var(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).ok()?;
		let escaped = serde_json::to_string(home.trim_end_matches(['/', '\\'])).ok()?;
		Some(escaped.trim_matches('"').to_string()).filter(|home| !home.is_empty())
	});
	match home {
		Some(home) if json.contains(home.as_str()) => json.replace(home.as_str(), "~"),
		_ => json,
	}
}

#[derive(Debug)]
pub struct OTelFileExporter {
	log_tx: mpsc::Sender<LogMessage>,
}

impl opentelemetry_sdk::trace::SpanExporter for OTelFileExporter {
	async fn export(&self, batch: Vec<SpanData>) -> opentelemetry_sdk::error::OTelSdkResult {
		for span in &batch {
			let otel_span = OtelSpan::from(span);

			let stderr = format!("{}", StderrFmt(span));
			let json = without_home_dir(serde_json::to_string(&otel_span).unwrap_or_default());

			let _ = self.log_tx.send(LogMessage::SerializedSpan { stderr, json });
		}
		Ok(())
	}
}

struct StderrFmt<'s>(&'s SpanData);

impl std::fmt::Display for StderrFmt<'_> {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		use colored::Colorize;

		let span = self.0;
		let duration = span.end_time.duration_since(span.start_time).unwrap_or_default();

		let target = span.attributes.iter().find(|a| a.key.as_str() == "target");
		let target_prefix = target.map(|t| format!("{}::", t.value)).unwrap_or_default();

		write!(f, "{}{} ({duration:?})", target_prefix.dimmed(), span.name.bold())?;

		let ids = format!(
			"(trace: {}, span: {}, parent: {})",
			span.span_context.trace_id(),
			span.span_context.span_id(),
			if span.parent_span_id == opentelemetry::trace::SpanId::INVALID {
				"none".to_string()
			} else {
				span.parent_span_id.to_string()
			},
		);
		write!(f, " {}", ids.dimmed())?;

		let attrs: Vec<_> = span.attributes.iter().filter(|a| a.key.as_str() != "target").collect();
		if !attrs.is_empty() {
			writeln!(f)?;
			for attr in &attrs {
				write!(f, "{}: {} ", attr.key.as_str().bold(), attr.value)?;
			}
		}

		if !span.events.is_empty() {
			write!(f, "\n{}", "events".black().on_white())?;
		}

		for event in span.events.iter() {
			let is_error = event.name == "exception";
			let since = event.timestamp.duration_since(span.start_time).unwrap_or_default();

			let level = event
				.attributes
				.iter()
				.find(|a| a.key.as_str() == "level")
				.map(|a| a.value.as_str().to_string())
				.unwrap_or_default();

			let level_colored = match level.as_str() {
				"WARN" => "warn".yellow(),
				"ERROR" => "error".red(),
				"DEBUG" => "debug".blue(),
				"TRACE" => "trace".cyan(),
				_ => "info".white(),
			};

			let event_name = if is_error {
				event
					.attributes
					.iter()
					.find(|a| a.key.as_str() == "exception.message")
					.map(|a| a.value.to_string())
					.unwrap_or_default()
			} else {
				event.name.to_string()
			};

			write!(f, "\n ({level_colored} at {since:?}) {event_name}")?;

			let extra: Vec<_> = event
				.attributes
				.iter()
				.filter(|a| !matches!(a.key.as_str(), "level" | "exception.message" | "target"))
				.collect();

			if extra.len() > 5 {
				writeln!(f)?;
				for attr in &extra {
					writeln!(f, "\t{}: {}", attr.key.as_str().bold(), attr.value)?;
				}
			} else {
				for attr in &extra {
					write!(f, " {}: {}", attr.key.as_str().bold(), attr.value)?;
				}
			}
		}

		writeln!(f)
	}
}

pub fn register_js_listener<R: Runtime>(app: &AppHandle<R>, log_sender: LogSender) {
	let tx = log_sender.0;
	app.listen("otel", move |event| {
		let spans: Vec<OtelSpan> = match serde_json::from_str(event.payload()) {
			Ok(s) => s,
			Err(e) => {
				eprintln!("Failed to deserialize JS otel spans: {e}");
				return;
			}
		};

		let lines: Vec<String> = spans.iter().filter_map(|span| serde_json::to_string(span).ok()).collect();

		let _ = tx.send(LogMessage::JsSerializedSpan(lines));
	});
}

pub fn open_telemetry<S: Send + Sync + for<'span> LookupSpan<'span> + Subscriber>(log_sender: LogSender) -> impl Layer<S> {
	let provider = SdkTracerProvider::builder()
		.with_simple_exporter(OTelFileExporter { log_tx: log_sender.0 })
		.build();

	opentelemetry::global::set_tracer_provider(provider);

	tracing_opentelemetry::layer()
		.with_location(false)
		.with_threads(false)
		.with_tracked_inactivity(false)
		.with_tracer(opentelemetry::global::tracer("app"))
}

#[cfg(test)]
mod tests {
	use super::without_home_dir;

	#[test]
	fn a_path_in_a_span_loses_the_home_directory() {
		let home = std::env::var(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap();
		let escaped = serde_json::to_string(&format!("{home}/docs")).unwrap();

		let json = without_home_dir(format!("{{\"path\":{escaped}}}"));

		assert_eq!(json, r#"{"path":"~/docs"}"#);
	}
}
