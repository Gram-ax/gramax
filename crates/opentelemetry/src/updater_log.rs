use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Written and size-capped by the app alone.
pub const UPDATER_LOG_FILE: &str = "updater.log";
/// Written and size-capped by the Windows installer alone (`nsis/updater-log.nsh`): the app only
/// reads it, so trimming `updater.log` can never drop a line the installer appends meanwhile.
pub const INSTALLER_LOG_FILE: &str = "updater-installer.log";
/// Handed from the app to the Windows installer it launches: `updater-attempt-<app pid>` holds the
/// attempt id, no trailing newline. The installer opens the one named after its parent process and
/// deletes it, so a second attempt of another process cannot hand its id to an earlier installer.
pub const ATTEMPT_FILE_PREFIX: &str = "updater-attempt-";
pub const MAX_LOG_BYTES: u64 = 256 * 1024;

/// The updater logs of `logs_dir` that exist, in the order they go into the diagnostics archive.
pub fn log_files(logs_dir: &Path) -> Vec<PathBuf> {
	[UPDATER_LOG_FILE, INSTALLER_LOG_FILE]
		.iter()
		.map(|name| logs_dir.join(name))
		.filter(|path| path.is_file())
		.collect()
}

/// An id that ties the app's lines of one install attempt to the installer's lines of it.
pub fn new_attempt_id(now: SystemTime, pid: u32) -> String {
	let millis = now.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
	format!("{millis:x}-{pid}")
}

pub fn attempt_file(logs_dir: &Path, pid: u32) -> PathBuf {
	logs_dir.join(format!("{ATTEMPT_FILE_PREFIX}{pid}"))
}

/// Leaves the attempt id for the installer the app with `pid` is about to launch.
pub fn write_attempt(logs_dir: &Path, attempt: &str, pid: u32) -> io::Result<()> {
	fs::create_dir_all(logs_dir)?;
	fs::write(attempt_file(logs_dir, pid), attempt)
}

/// Takes the handoff back when the installer did not start, so it does not linger in the logs folder.
pub fn withdraw_attempt(logs_dir: &Path, pid: u32) -> io::Result<()> {
	match fs::remove_file(attempt_file(logs_dir, pid)) {
		Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
		result => result,
	}
}

pub fn append(logs_dir: &Path, event: &str) -> io::Result<()> {
	append_at(logs_dir, event, SystemTime::now(), MAX_LOG_BYTES)
}

pub fn append_at(logs_dir: &Path, event: &str, now: SystemTime, max_bytes: u64) -> io::Result<()> {
	fs::create_dir_all(logs_dir)?;
	let path = logs_dir.join(UPDATER_LOG_FILE);

	let sanitized: String = event.chars().map(|c| if matches!(c, '\r' | '\n') { ' ' } else { c }).collect();
	let line = format!("{} [app] {sanitized}\n", format_utc_timestamp(now));

	{
		let mut file = OpenOptions::new().create(true).append(true).open(&path)?;
		file.write_all(line.as_bytes())?;
		file.flush()?;
	}

	if max_bytes > 0 && fs::metadata(&path)?.len() > max_bytes {
		trim_to_tail(&path, max_bytes as usize)?;
	}

	Ok(())
}

fn trim_to_tail(path: &Path, max_bytes: usize) -> io::Result<()> {
	let bytes = fs::read(path)?;
	if bytes.len() <= max_bytes {
		return Ok(());
	}

	let keep = (max_bytes / 2).max(1);
	let tail = select_tail(&bytes, keep, max_bytes);

	let tmp_path = path.with_extension("log.tmp");
	fs::write(&tmp_path, tail)?;
	if fs::rename(&tmp_path, path).is_err() {
		let _ = fs::remove_file(&tmp_path);
		fs::write(path, tail)?;
	}

	Ok(())
}

fn select_tail(bytes: &[u8], keep: usize, max_bytes: usize) -> &[u8] {
	let start = bytes.len().saturating_sub(keep);
	let slice = &bytes[start..];

	if start > 0 {
		if let Some(newline) = slice.iter().position(|&b| b == b'\n') {
			let after = &slice[newline + 1..];
			if !after.is_empty() {
				return after;
			}
		}
	}

	// Single trailing line is larger than `keep`: keep the last line if it fits within `max_bytes`,
	// otherwise keep the trailing `max_bytes` bytes.
	let without_trailing_nl = bytes.strip_suffix(b"\n").unwrap_or(bytes);
	if let Some(last_nl) = without_trailing_nl.iter().rposition(|&b| b == b'\n') {
		let last_line = &bytes[last_nl + 1..];
		if last_line.len() <= max_bytes {
			return last_line;
		}
	}

	&bytes[bytes.len().saturating_sub(max_bytes)..]
}

fn format_utc_timestamp(now: SystemTime) -> String {
	let secs = now.duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
	let days = (secs / 86_400) as i64;
	let secs_of_day = secs % 86_400;
	let hour = secs_of_day / 3_600;
	let minute = (secs_of_day % 3_600) / 60;
	let second = secs_of_day % 60;
	let (year, month, day) = civil_from_days(days);
	format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

// Howard Hinnant's civil-from-days algorithm (days since 1970-01-01).
fn civil_from_days(days_since_epoch: i64) -> (i64, u32, u32) {
	let z = days_since_epoch + 719_468;
	let era = z.div_euclid(146_097);
	let doe = z.rem_euclid(146_097) as u64;
	let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
	let y = yoe as i64 + era * 400;
	let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
	let mp = (5 * doy + 2) / 153;
	let d = doy - (153 * mp + 2) / 5 + 1;
	let m = if mp < 10 { mp + 3 } else { mp - 9 };
	let y = y + i64::from(m <= 2);
	(y, m as u32, d as u32)
}

#[cfg(test)]
mod tests {
	use super::*;
	use std::path::PathBuf;
	use std::time::Duration;

	fn temp_dir(name: &str) -> PathBuf {
		let dir = std::env::temp_dir()
			.join(format!("gramax-updater-log-test-{}", std::process::id()))
			.join(name);
		let _ = fs::remove_dir_all(&dir);
		dir
	}

	#[test]
	fn formats_utc_timestamps() {
		assert_eq!(format_utc_timestamp(UNIX_EPOCH), "1970-01-01T00:00:00Z");
		// 2024-02-29T23:59:59Z (leap day)
		assert_eq!(
			format_utc_timestamp(UNIX_EPOCH + Duration::from_secs(1_709_251_199)),
			"2024-02-29T23:59:59Z"
		);
		// 2026-11-23T13:15:02Z
		assert_eq!(
			format_utc_timestamp(UNIX_EPOCH + Duration::from_secs(1_795_439_702)),
			"2026-11-23T13:15:02Z"
		);
	}

	#[test]
	fn appends_lines_and_sanitizes_newlines() {
		let dir = temp_dir("append");
		let t = UNIX_EPOCH + Duration::from_secs(1_795_439_702);

		append_at(&dir, "startup version=2026.11.1", t, MAX_LOG_BYTES).unwrap();
		append_at(&dir, "install failed\nerror=access denied\r\nretry", t, MAX_LOG_BYTES).unwrap();

		let content = fs::read_to_string(dir.join(UPDATER_LOG_FILE)).unwrap();
		assert_eq!(
			content,
			"2026-11-23T13:15:02Z [app] startup version=2026.11.1\n\
			 2026-11-23T13:15:02Z [app] install failed error=access denied  retry\n"
		);

		let _ = fs::remove_dir_all(&dir);
	}

	#[test]
	fn trims_oldest_lines_at_line_boundary_when_size_exceeds_cap() {
		let dir = temp_dir("trim");
		let t = UNIX_EPOCH + Duration::from_secs(1_795_439_702);

		for i in 0..20 {
			append_at(&dir, &format!("event-{i:02}"), t, 200).unwrap();
		}

		let content = fs::read_to_string(dir.join(UPDATER_LOG_FILE)).unwrap();
		assert!(content.len() <= 200, "expected <= 200 bytes, got {}", content.len());
		let lines: Vec<&str> = content.lines().collect();
		assert!(!lines.is_empty());
		assert!(lines.iter().all(|line| line.starts_with("2026-11-23T13:15:02Z [app] event-")));
		assert_eq!(lines.last().copied(), Some("2026-11-23T13:15:02Z [app] event-19"));

		let _ = fs::remove_dir_all(&dir);
	}

	#[test]
	fn lists_only_existing_updater_logs_app_log_first() {
		let dir = temp_dir("log-files");
		fs::create_dir_all(&dir).unwrap();
		assert!(log_files(&dir).is_empty());

		fs::write(dir.join(INSTALLER_LOG_FILE), "x\n").unwrap();
		assert_eq!(log_files(&dir), vec![dir.join(INSTALLER_LOG_FILE)]);

		fs::write(dir.join(UPDATER_LOG_FILE), "x\n").unwrap();
		write_attempt(&dir, "a", 1).unwrap();
		assert_eq!(log_files(&dir), vec![dir.join(UPDATER_LOG_FILE), dir.join(INSTALLER_LOG_FILE)]);

		let _ = fs::remove_dir_all(&dir);
	}

	#[test]
	fn trimming_the_app_log_leaves_the_installer_log_alone() {
		let dir = temp_dir("separate-logs");
		let t = UNIX_EPOCH + Duration::from_secs(1_795_439_702);
		fs::create_dir_all(&dir).unwrap();
		let installer_line = "2026-11-23T13:15:02Z [nsis] install-failed version=2026.11.2\r\n";
		fs::write(dir.join(INSTALLER_LOG_FILE), installer_line).unwrap();

		for i in 0..20 {
			append_at(&dir, &format!("event-{i:02}"), t, 200).unwrap();
		}

		assert_eq!(fs::read_to_string(dir.join(INSTALLER_LOG_FILE)).unwrap(), installer_line);
		let _ = fs::remove_dir_all(&dir);
	}

	#[test]
	fn attempt_handoff_is_named_by_pid_and_holds_the_id_without_trailing_newline() {
		let dir = temp_dir("attempt");
		let attempt = new_attempt_id(UNIX_EPOCH + Duration::from_millis(1_795_439_702_123), 4242);
		assert_eq!(attempt, "1a2088bb06b-4242");

		write_attempt(&dir, &attempt, 4242).unwrap();
		assert_eq!(fs::read_to_string(dir.join("updater-attempt-4242")).unwrap(), "1a2088bb06b-4242");

		withdraw_attempt(&dir, 4242).unwrap();
		assert!(!attempt_file(&dir, 4242).exists());
		withdraw_attempt(&dir, 4242).unwrap();

		let _ = fs::remove_dir_all(&dir);
	}

	#[test]
	fn a_later_attempt_does_not_take_over_an_earlier_processs_handoff() {
		let dir = temp_dir("attempt-per-process");

		write_attempt(&dir, "first", 4242).unwrap();
		write_attempt(&dir, "second", 5151).unwrap();

		assert_eq!(fs::read_to_string(dir.join("updater-attempt-4242")).unwrap(), "first");
		assert_eq!(fs::read_to_string(dir.join("updater-attempt-5151")).unwrap(), "second");

		let _ = fs::remove_dir_all(&dir);
	}

	#[test]
	fn keeps_latest_line_when_it_exceeds_half_cap() {
		let dir = temp_dir("large-line");
		let t = UNIX_EPOCH + Duration::from_secs(1_795_439_702);

		append_at(&dir, "short", t, 120).unwrap();
		let long_event = "x".repeat(60);
		append_at(&dir, &long_event, t, 120).unwrap();

		let content = fs::read_to_string(dir.join(UPDATER_LOG_FILE)).unwrap();
		assert!(content.len() <= 120, "expected <= 120 bytes, got {}", content.len());
		assert_eq!(content, format!("2026-11-23T13:15:02Z [app] {long_event}\n"));

		let _ = fs::remove_dir_all(&dir);
	}
}
