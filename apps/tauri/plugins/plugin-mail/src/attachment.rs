use std::io::{Read, Write};

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use imap_proto::SectionPath;
use quoted_printable::ParseMode;
use serde::Deserialize;

use super::RequestError;

pub(super) const MAX_ENCODED_ATTACHMENT_BYTES: usize = 32 * 1024 * 1024;

#[derive(Deserialize)]
pub(super) struct Part {
	pub uid: u32,
	pub section: String,
	encoding: Encoding,
}

#[derive(Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Encoding {
	Base64,
	QuotedPrintable,
	#[serde(rename = "7bit")]
	SevenBit,
	#[serde(rename = "8bit")]
	EightBit,
	Binary,
}

impl Part {
	pub fn validate(&self) -> Result<(), RequestError> {
		let _ = self.section_path()?;
		Ok(())
	}

	fn section_path(&self) -> Result<Vec<u32>, RequestError> {
		if self.uid == 0 || self.section.len() > 128 {
			return Err("attachment requires a positive UID and a numeric MIME section".into());
		}
		let mut segments = Vec::new();
		for segment in self.section.split('.') {
			if segment.starts_with('0') || !segment.bytes().all(|b| b.is_ascii_digit()) {
				return Err("attachment requires a positive UID and a numeric MIME section".into());
			}
			let num = segment
				.parse::<u32>()
				.map_err(|_| RequestError::from("attachment requires a positive UID and a numeric MIME section"))?;
			segments.push(num);
		}
		Ok(segments)
	}

	pub fn fetch<T: Read + Write>(&self, session: &mut imap::Session<T>) -> Result<Vec<u8>, RequestError> {
		let path = SectionPath::Part(self.section_path()?, None);
		let query = format!("(UID BODY.PEEK[{}])", self.section);
		let fetches = session
			.uid_fetch(self.uid.to_string(), query)
			.map_err(|e| RequestError {
				message: format!("IMAP attachment fetch failed: {e}"),
			})?;
		let bytes = fetches
			.iter()
			.filter(|fetch| fetch.uid == Some(self.uid))
			.find_map(|fetch| fetch.section(&path))
			.ok_or("IMAP server did not return the requested attachment")?;
		if bytes.len() > MAX_ENCODED_ATTACHMENT_BYTES {
			return Err("IMAP attachment exceeds the 32 MiB transfer limit".into());
		}
		self.decode(bytes.to_vec())
	}

	fn decode(&self, mut bytes: Vec<u8>) -> Result<Vec<u8>, RequestError> {
		match self.encoding {
			Encoding::Base64 => {
				bytes.retain(|b| !b.is_ascii_whitespace());
				STANDARD.decode(bytes).map_err(|_| "invalid base64 attachment".into())
			}
			Encoding::QuotedPrintable => {
				quoted_printable::decode(&bytes, ParseMode::Robust).map_err(|_| "invalid quoted-printable attachment".into())
			}
			Encoding::SevenBit | Encoding::EightBit | Encoding::Binary => Ok(bytes),
		}
	}
}

#[cfg(test)]
mod tests {
	use std::io::{Cursor, Read, Write};

	use super::*;

	#[derive(Debug)]
	struct MockStream {
		read: Cursor<Vec<u8>>,
		written: Vec<u8>,
	}

	impl MockStream {
		fn new(response: Vec<u8>) -> Self {
			Self {
				read: Cursor::new(response),
				written: Vec::new(),
			}
		}
	}

	impl Read for MockStream {
		fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
			self.read.read(buf)
		}
	}

	impl Write for MockStream {
		fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
			self.written.extend_from_slice(buf);
			Ok(buf.len())
		}

		fn flush(&mut self) -> std::io::Result<()> {
			Ok(())
		}
	}

	fn mock_session(fetch_response: Vec<u8>) -> imap::Session<MockStream> {
		let mut wire = b"* OK ready\r\na1 OK LOGIN completed\r\n".to_vec();
		wire.extend(fetch_response);
		let mut client = imap::Client::new(MockStream::new(wire));
		client.read_greeting().unwrap();
		client.login("user", "pass").unwrap()
	}

	fn part(encoding: Encoding) -> Part {
		Part {
			uid: 42,
			section: "1.2".into(),
			encoding,
		}
	}

	#[test]
	fn reads_exact_binary_literal_and_accepts_uid_after_body() {
		let payload = b"\0\xff\r\na2 OK\r\n";
		let mut response = format!("* 9 FETCH (BODY[1.2] {{{}}}\r\n", payload.len()).into_bytes();
		response.extend(payload);
		response.extend(b" UID 42)\r\na2 OK FETCH completed\r\n");
		let mut session = mock_session(response);
		assert_eq!(part(Encoding::Binary).fetch(&mut session).unwrap(), payload);
	}

	#[test]
	fn decodes_mime_transfer_encodings() {
		let response = b"* 9 FETCH (UID 42 BODY[1.2] {10}\r\nAAEC\r\n/w==)\r\na2 OK FETCH completed\r\n".to_vec();
		let mut session = mock_session(response);
		assert_eq!(part(Encoding::Base64).fetch(&mut session).unwrap(), b"\0\x01\x02\xff");

		let response = b"* 9 FETCH (UID 42 BODY[1.2] {7}\r\n=FF=\r\nA)\r\na2 OK FETCH completed\r\n".to_vec();
		let mut session = mock_session(response);
		assert_eq!(part(Encoding::QuotedPrintable).fetch(&mut session).unwrap(), b"\xffA");
	}

	#[test]
	fn decodes_quoted_printable_soft_breaks_with_padding_and_lf() {
		let payload = b"foo= \t\r\nbar=\nbaz= \nqux=3D";
		let mut response = format!("* 9 FETCH (UID 42 BODY[1.2] {{{}}}\r\n", payload.len()).into_bytes();
		response.extend(payload);
		response.extend(b")\r\na2 OK FETCH completed\r\n");
		let mut session = mock_session(response);
		assert_eq!(part(Encoding::QuotedPrintable).fetch(&mut session).unwrap(), b"foobarbazqux=");
	}

	#[test]
	fn skips_unsolicited_fetch_for_same_uid_without_body() {
		let response = b"* 9 FETCH (UID 42 FLAGS (\\Seen))\r\n* 9 FETCH (UID 42 BODY[1.2] {4}\r\ndata)\r\na2 OK FETCH completed\r\n".to_vec();
		let mut session = mock_session(response);
		assert_eq!(part(Encoding::Binary).fetch(&mut session).unwrap(), b"data");
	}

	#[test]
	fn rejects_missing_truncated_wrong_uid_and_invalid_section() {
		for response in [
			b"a2 OK FETCH completed\r\n".to_vec(),
			b"* 9 FETCH (UID 42 BODY[1.2] {3}\r\na".to_vec(),
			b"* 9 FETCH (UID 43 BODY[1.2] {1}\r\na)\r\na2 OK FETCH completed\r\n".to_vec(),
		] {
			let mut session = mock_session(response);
			assert!(part(Encoding::Binary).fetch(&mut session).is_err());
		}

		let bad_part = Part {
			uid: 42,
			section: "01.2".into(),
			encoding: Encoding::Binary,
		};
		assert!(bad_part.validate().is_err());
	}
}
