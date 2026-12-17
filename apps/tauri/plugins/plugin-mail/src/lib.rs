use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use lettre::address::Envelope;
use lettre::transport::smtp::authentication::Credentials;
use lettre::transport::smtp::client::{Tls, TlsParameters};
use lettre::{Address, SmtpTransport, Transport};
use mailparse::{addrparse_header, parse_headers, MailAddr, MailHeader};
use serde::Deserialize;
use serde::Serialize;
use tauri::Runtime;
use url::Url;

mod attachment;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const IO_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_BODY_CHARS: usize = 256 * 1024;
const MAX_RAW_IMAP_BYTES: usize = 2 * 1024 * 1024;

#[derive(Deserialize)]
struct Auth {
	username: String,
	password: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Request {
	url: String,
	command: Option<String>,
	body: Option<String>,
	auth: Option<Auth>,
	attachment: Option<attachment::Part>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Response {
	status: String,
	status_text: String,
	ok: bool,
	body: String,
	truncated: bool,
	#[serde(skip_serializing_if = "Option::is_none")]
	attachment_base64: Option<String>,
}

#[derive(Debug, Serialize)]
struct RequestError {
	message: String,
}

impl From<&str> for RequestError {
	fn from(message: &str) -> Self {
		Self { message: message.into() }
	}
}

impl From<std::io::Error> for RequestError {
	fn from(error: std::io::Error) -> Self {
		RequestError { message: error.to_string() }
	}
}

impl From<native_tls::Error> for RequestError {
	fn from(error: native_tls::Error) -> Self {
		RequestError { message: error.to_string() }
	}
}

impl From<url::ParseError> for RequestError {
	fn from(error: url::ParseError) -> Self {
		RequestError { message: error.to_string() }
	}
}

struct LimitedStream<S> {
	inner: S,
	remaining: usize,
	limit_error: &'static str,
}

impl<S> LimitedStream<S> {
	fn new(inner: S, limit: usize, limit_error: &'static str) -> Self {
		Self {
			inner,
			remaining: limit,
			limit_error,
		}
	}
}

impl<S: Read> Read for LimitedStream<S> {
	fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
		if self.remaining == 0 {
			return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, self.limit_error));
		}
		let max = buf.len().min(self.remaining);
		let count = self.inner.read(&mut buf[..max])?;
		self.remaining -= count;
		Ok(count)
	}
}

impl<S: Write> Write for LimitedStream<S> {
	fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
		self.inner.write(buf)
	}

	fn flush(&mut self) -> std::io::Result<()> {
		self.inner.flush()
	}
}

fn send(req: Request) -> std::result::Result<Response, RequestError> {
	let url = Url::parse(&req.url)?;
	let host = url.host_str().ok_or_else(|| RequestError {
		message: "url host is required".into(),
	})?;
	let (is_imap, default_port) = match url.scheme() {
		"imaps" => (true, 993),
		"smtps" => (false, 465),
		other => {
			return Err(RequestError {
				message: format!("only imaps:// and smtps:// are supported, got: {other}"),
			})
		}
	};
	let port = url.port().unwrap_or(default_port);
	let mailbox = url
		.path_segments()
		.map(|s| {
			s.filter(|p| !p.is_empty())
				.map(|p| percent_encoding::percent_decode_str(p).decode_utf8_lossy())
				.collect::<Vec<_>>()
				.join("/")
		})
		.filter(|s| !s.is_empty());

	if let Some(part) = &req.attachment {
		if !is_imap || mailbox.is_none() || req.command.is_some() || req.body.is_some() {
			return Err("attachment requires an IMAPS mailbox without command or body".into());
		}
		if mailbox.as_deref().is_some_and(has_imap_line_break)
			|| req
				.auth
				.as_ref()
				.is_some_and(|auth| has_imap_line_break(&auth.username) || has_imap_line_break(&auth.password))
		{
			return Err("invalid IMAP mailbox or credentials".into());
		}
		part.validate()?;
	}

	if is_imap && req.command.as_deref().map(str::trim).is_some_and(has_imap_line_break) {
		return Err("invalid IMAP command".into());
	}

	if is_imap {
		imap_request(host, port, mailbox, req)
	} else {
		smtp_request(host, port, req)
	}
}

fn connect_tls(host: &str, port: u16) -> std::result::Result<native_tls::TlsStream<TcpStream>, RequestError> {
	let mut last_error = None;
	for addr in (host, port).to_socket_addrs()? {
		match TcpStream::connect_timeout(&addr, CONNECT_TIMEOUT) {
			Ok(stream) => {
				stream.set_read_timeout(Some(IO_TIMEOUT))?;
				stream.set_write_timeout(Some(IO_TIMEOUT))?;
				let tls = native_tls::TlsConnector::new()?
					.connect(host, stream)
					.map_err(|e| RequestError { message: e.to_string() })?;
				return Ok(tls);
			}
			Err(e) => last_error = Some(e),
		}
	}
	match last_error {
		None => Err(RequestError {
			message: format!("cannot resolve {host}:{port}"),
		}),
		Some(e) => Err(e.into()),
	}
}

fn imap_error_response(err: imap::Error) -> std::result::Result<Response, RequestError> {
	match err {
		imap::Error::No(text) => Ok(response("NO", &text, &[], false, false)),
		imap::Error::Bad(text) => Ok(response("BAD", &text, &[], false, false)),
		other => Err(RequestError {
			message: other.to_string(),
		}),
	}
}

fn imap_request(host: &str, port: u16, mailbox: Option<String>, req: Request) -> std::result::Result<Response, RequestError> {
	let tls = connect_tls(host, port)?;
	let (limit, limit_error) = if req.attachment.is_some() {
		(
			attachment::MAX_ENCODED_ATTACHMENT_BYTES + MAX_BODY_CHARS,
			"IMAP attachment exceeds the 32 MiB transfer limit",
		)
	} else {
		(MAX_RAW_IMAP_BYTES, "IMAP response exceeds the transfer limit")
	};
	let stream = LimitedStream::new(tls, limit, limit_error);
	let mut client = imap::Client::new(stream);
	client.read_greeting().map_err(|e| RequestError {
		message: e.to_string(),
	})?;

	let Some(auth) = &req.auth else {
		if mailbox.is_none() && req.command.is_none() && req.attachment.is_none() {
			return Ok(response("OK", "", &[], true, false));
		}
		return Err("IMAP authentication is required".into());
	};

	let mut session = match client.login(&auth.username, &auth.password) {
		Ok(session) => session,
		Err((err, _)) => return imap_error_response(err),
	};

	if let Some(mailbox) = &mailbox {
		let res = if req.attachment.is_some() {
			session.examine(mailbox)
		} else {
			session.select(mailbox)
		};
		if let Err(err) = res {
			let _ = session.logout();
			return imap_error_response(err);
		}
	}

	if let Some(part) = &req.attachment {
		let bytes = part.fetch(&mut session)?;
		let _ = session.logout();
		let mut result = response("OK", "", &[], true, false);
		result.attachment_base64 = Some(STANDARD.encode(bytes));
		return Ok(result);
	}

	if let Some(cmd) = req.command.as_deref().map(str::trim).filter(|c| !c.is_empty()) {
		let res = session.run_command_and_read_response(cmd);
		let _ = session.logout();
		return match res {
			Ok(raw) => {
				let text = String::from_utf8_lossy(&raw).replace("\r\n", "\n");
				let text = text.trim_end_matches('\n').to_string();
				let lines = if text.is_empty() { Vec::new() } else { vec![text] };
				Ok(response("OK", "", &lines, true, false))
			}
			Err(err) => imap_error_response(err),
		};
	}

	let _ = session.logout();
	Ok(response("OK", "", &[], true, false))
}

fn smtp_request(host: &str, port: u16, req: Request) -> std::result::Result<Response, RequestError> {
	let raw = req.body.ok_or_else(|| RequestError {
		message: "body is required for SMTP".into(),
	})?;
	let (envelope, data) = parse_rfc822(&raw)?;

	let tls = TlsParameters::new(host.to_string()).map_err(|e| RequestError {
		message: e.to_string(),
	})?;
	let mut builder = SmtpTransport::builder_dangerous(host)
		.port(port)
		.tls(Tls::Wrapper(tls))
		.timeout(Some(IO_TIMEOUT));
	if let Some(auth) = req.auth {
		builder = builder.credentials(Credentials::new(auth.username, auth.password));
	}
	let mailer = builder.build();

	match mailer.send_raw(&envelope, &data) {
		Ok(resp) => {
			let code = resp.code().to_string();
			let lines: Vec<String> = resp.message().map(str::to_string).collect();
			let status_text = lines.last().cloned().unwrap_or_default();
			Ok(response(&code, &status_text, &lines, resp.is_positive(), false))
		}
		Err(err) => {
			if let Some(code) = err.status() {
				let msg = err.to_string();
				Ok(response(&code.to_string(), &msg, std::slice::from_ref(&msg), false, false))
			} else {
				Err(RequestError {
					message: err.to_string(),
				})
			}
		}
	}
}

fn has_imap_line_break(value: &str) -> bool {
	value.contains(['\r', '\n', '\0'])
}

fn response(status: &str, status_text: &str, lines: &[String], ok: bool, truncated: bool) -> Response {
	let body = lines.join("\n");
	let truncated = truncated || body.chars().count() > MAX_BODY_CHARS;
	Response {
		status: status.to_string(),
		status_text: status_text.to_string(),
		ok,
		body: if truncated { body.chars().take(MAX_BODY_CHARS).collect() } else { body },
		truncated,
		attachment_base64: None,
	}
}

fn extract_addresses(header: &MailHeader<'_>) -> std::result::Result<Vec<String>, RequestError> {
	let parsed = addrparse_header(header).map_err(|e| RequestError {
		message: format!("invalid email address in {} header: {e}", header.get_key_ref().trim()),
	})?;
	let mut out = Vec::new();
	for addr in parsed.iter() {
		match addr {
			MailAddr::Single(single) => out.push(single.addr.clone()),
			MailAddr::Group(group) => {
				out.extend(group.addrs.iter().map(|s| s.addr.clone()));
			}
		}
	}
	Ok(out)
}

fn parse_rfc822(raw: &str) -> std::result::Result<(Envelope, Vec<u8>), RequestError> {
	let normalized = raw.replace("\r\n", "\n").replace('\r', "\n").replace('\n', "\r\n");
	if !normalized.contains("\r\n\r\n") {
		return Err("SMTP body must include a header/body separator".into());
	}
	let (headers, body_offset) = parse_headers(normalized.as_bytes()).map_err(|e| RequestError {
		message: format!("invalid RFC 822 message: {e}"),
	})?;

	let mut from = None;
	let mut recipients = Vec::new();
	let mut data = Vec::with_capacity(normalized.len());

	for header in &headers {
		let key = header.get_key_ref();
		let key_name = key.trim();
		if key_name.eq_ignore_ascii_case("from") && from.is_none() {
			from = extract_addresses(header)?.into_iter().next();
		}
		if key_name.eq_ignore_ascii_case("to") || key_name.eq_ignore_ascii_case("cc") || key_name.eq_ignore_ascii_case("bcc") {
			recipients.extend(extract_addresses(header)?);
		}
		if !key_name.eq_ignore_ascii_case("bcc") {
			data.extend_from_slice(key_name.as_bytes());
			data.extend_from_slice(b": ");
			data.extend_from_slice(header.get_value_raw());
			data.extend_from_slice(b"\r\n");
		}
	}

	let from = from.ok_or_else(|| RequestError {
		message: "SMTP body must include a From header".into(),
	})?;
	recipients.sort();
	recipients.dedup();
	if recipients.is_empty() {
		return Err("SMTP body must include To, Cc or Bcc recipients".into());
	}

	let from_addr: Address = from.parse().map_err(|e| RequestError {
		message: format!("invalid From address '{from}': {e}"),
	})?;
	let to_addrs: Vec<Address> = recipients
		.iter()
		.map(|addr| {
			addr.parse().map_err(|e| RequestError {
				message: format!("invalid recipient address '{addr}': {e}"),
			})
		})
		.collect::<std::result::Result<_, _>>()?;
	let envelope = Envelope::new(Some(from_addr), to_addrs).map_err(|e| RequestError {
		message: format!("invalid SMTP envelope: {e}"),
	})?;

	let body = normalized.as_bytes()[body_offset..].strip_prefix(b"\r\n").unwrap_or(&normalized.as_bytes()[body_offset..]);
	data.extend_from_slice(b"\r\n");
	data.extend_from_slice(body);

	Ok((envelope, data))
}

mod commands {
	use tauri::*;
	use tauri_otel_context::OtelContext;

	use super::*;

	#[command(async)]
	pub async fn mail_request(_otel: OtelContext, req: Request) -> std::result::Result<Response, RequestError> {
		drop(_otel);
		tauri::async_runtime::spawn_blocking(move || send(req))
			.await
			.map_err(|e| RequestError { message: e.to_string() })?
	}
}

pub fn init<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
	use commands::*;

	tauri::plugin::Builder::new("plugin-mail")
		.invoke_handler(tauri::generate_handler![mail_request])
		.build()
}

#[cfg(test)]
mod tests {
	use std::io::Cursor;

	use super::*;

	#[test]
	fn parses_rfc822_envelope_and_strips_bcc() {
		let raw = "From: Alice <alice@example.com>\nTo: Bob <bob@example.com>, carol@example.com\nCc: dave@example.com\nBcc: secret@example.com\nSubject: Hello\n\nBody line 1\nBody line 2";
		let (envelope, data) = parse_rfc822(raw).unwrap();
		assert_eq!(envelope.from().map(|a| a.to_string()), Some("alice@example.com".into()));
		let to: Vec<String> = envelope.to().iter().map(|a| a.to_string()).collect();
		assert_eq!(
			to,
			vec!["bob@example.com", "carol@example.com", "dave@example.com", "secret@example.com"]
		);
		let text = String::from_utf8(data).unwrap();
		assert!(!text.contains("secret@example.com"));
		assert!(!text.to_ascii_lowercase().contains("bcc:"));
		assert!(text.contains("Subject: Hello\r\n\r\nBody line 1\r\nBody line 2"));

		let obs_raw = "From : Alice <alice@example.com>\nTo : bob@example.com\nCc : dave@example.com\nBcc : secret@example.com\nSubject : Hello\n\nBody";
		let (obs_envelope, obs_data) = parse_rfc822(obs_raw).unwrap();
		assert_eq!(obs_envelope.from().map(|a| a.to_string()), Some("alice@example.com".into()));
		let obs_to: Vec<String> = obs_envelope.to().iter().map(|a| a.to_string()).collect();
		assert_eq!(obs_to, vec!["bob@example.com", "dave@example.com", "secret@example.com"]);
		let obs_text = String::from_utf8(obs_data).unwrap();
		assert!(!obs_text.contains("secret@example.com"));
		assert!(!obs_text.to_ascii_lowercase().contains("bcc"));
		assert!(obs_text.contains("Subject: Hello\r\n\r\nBody"));
	}

	#[test]
	fn rejects_imap_command_with_line_break() {
		for cmd in ["NOOP\r\nLOGOUT", "NOOP\nLOGOUT", "NOOP\0"] {
			let err = send(Request {
				url: "imaps://mail.example.com/INBOX".into(),
				command: Some(cmd.into()),
				body: None,
				auth: None,
				attachment: None,
			})
			.err()
			.expect("expected invalid IMAP command error");
			assert_eq!(err.message, "invalid IMAP command");
		}
	}

	#[test]
	fn rejects_rfc822_without_separator_from_or_recipients() {
		assert!(parse_rfc822("From: a@example.com\nTo: b@example.com").is_err());
		assert!(parse_rfc822("To: b@example.com\n\nhi").is_err());
		assert!(parse_rfc822("From: a@example.com\n\nhi").is_err());
	}

	#[test]
	fn limited_stream_rejects_oversized_reads() {
		let mut stream = LimitedStream::new(Cursor::new(vec![b'x'; 10]), 5, "too large");
		let mut buf = [0u8; 8];
		assert_eq!(stream.read(&mut buf).unwrap(), 5);
		let err = stream.read(&mut buf).unwrap_err();
		assert_eq!(err.kind(), std::io::ErrorKind::InvalidData);
		assert!(err.to_string().contains("too large"));
	}
}
