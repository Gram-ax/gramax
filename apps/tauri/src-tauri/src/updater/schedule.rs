use std::sync::Mutex;
use std::time::Duration;
use std::time::SystemTime;

use tauri::*;
use tokio::time::MissedTickBehavior;

use crate::updater::UpdaterExt as _;

// Ticks against a wall-clock deadline instead of one long sleep: tokio timers run on the monotonic
// clock, which stands still while the system sleeps. A check runs at most one tick late.
const TICK: Duration = Duration::from_secs(10 * 60);
// Right after wake or login the network may not be up yet, so an unreachable server is retried early.
const RETRY_DELAY: Duration = Duration::from_secs(10 * 60);

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleSettings {
	enabled: bool,
	period_ms: Option<u64>,
}

#[derive(Debug, PartialEq)]
enum Retry {
	None,
	Pending(SystemTime),
	/// The retry has run; the next regular check may earn a new one.
	Spent,
}

#[derive(Debug)]
pub struct UpdateSchedule {
	enabled: bool,
	period: Option<Duration>,
	/// `None` until the first check of this process, which the timer makes on launch.
	last_check: Option<SystemTime>,
	retry: Retry,
	/// Set while a scheduled check runs, so a second window's timer does not start the same check twice.
	in_flight: bool,
}

impl UpdateSchedule {
	fn new() -> Self {
		Self {
			enabled: false,
			period: None,
			last_check: None,
			retry: Retry::None,
			in_flight: false,
		}
	}

	fn set(&mut self, settings: ScheduleSettings) {
		self.enabled = settings.enabled;
		self.period = settings.period_ms.map(Duration::from_millis);
	}

	pub fn record_check(&mut self, now: SystemTime) {
		self.last_check = Some(now);
		self.retry = match self.retry {
			Retry::Pending(retry_at) if now >= retry_at => Retry::Spent,
			_ => Retry::None,
		};
	}

	pub fn record_unreachable(&mut self, now: SystemTime) {
		if self.retry == Retry::None {
			self.retry = Retry::Pending(now + RETRY_DELAY);
		}
	}

	fn is_due(&self, now: SystemTime) -> bool {
		if !self.enabled || self.in_flight {
			return false;
		}

		if matches!(self.retry, Retry::Pending(retry_at) if now >= retry_at) {
			return true;
		}

		let Some(period) = self.period else {
			return false;
		};

		let Some(last_check) = self.last_check else {
			return true;
		};

		// A last check in the future means the clock was set back; waiting for it could take arbitrarily long.
		now.duration_since(last_check).map_or(true, |elapsed| elapsed >= period)
	}
}

pub trait UpdateScheduleExt<R: Runtime> {
	fn setup_update_schedule(&self);
	fn update_schedule(&self) -> std::sync::MutexGuard<'_, UpdateSchedule>;
}

impl<R: Runtime> UpdateScheduleExt<R> for AppHandle<R> {
	fn setup_update_schedule(&self) {
		self.manage(Mutex::new(UpdateSchedule::new()));

		let app = self.clone();
		async_runtime::spawn(async move {
			let mut ticks = tokio::time::interval(TICK);
			ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
			loop {
				ticks.tick().await;
				// Each check gets its own task: a panic in it ends that task, not the timer.
				let app = app.clone();
				async_runtime::spawn(async move { check_if_due(&app).await });
			}
		});
	}

	fn update_schedule(&self) -> std::sync::MutexGuard<'_, UpdateSchedule> {
		self.state::<Mutex<UpdateSchedule>>().inner().lock().unwrap()
	}
}

async fn check_if_due<R: Runtime>(app: &AppHandle<R>) {
	// The decision and the claim go under one guard: every restored window hands over the schedule at
	// launch, so without it they would all pass `is_due` before the first check records itself.
	{
		let mut schedule = app.update_schedule();
		if !schedule.is_due(SystemTime::now()) {
			return;
		}
		schedule.in_flight = true;
	}

	let _in_flight = InFlight(app);
	scheduled_check(app).await;
}

/// Clears `in_flight` on drop, so a check that panics does not block every check after it.
struct InFlight<'a, R: Runtime>(&'a AppHandle<R>);

impl<R: Runtime> Drop for InFlight<'_, R> {
	fn drop(&mut self) {
		self.0.update_schedule().in_flight = false;
	}
}

#[instrument(skip(app))]
async fn scheduled_check<R: Runtime>(app: &AppHandle<R>) {
	// `updater_init` runs on its own thread, so the updater may not be up yet when the first window
	// hands over the schedule. Nothing is recorded here: the next tick checks once it is up.
	let Ok(updater) = app.updater() else {
		return;
	};

	if let Err(e) = updater.check(super::CheckRequest::Background).await {
		// The user did not ask for this check, so an unreachable server stays quiet — it is retried anyway.
		if !e.is_unreachable() {
			_ = super::emit_error(app.clone(), &e);
		}
	}
}

#[instrument(skip(app))]
#[command]
pub fn update_schedule_set<R: Runtime>(app: AppHandle<R>, schedule: ScheduleSettings) {
	app.update_schedule().set(schedule);
	// The first window to hand over a timer starts the launch check without waiting for a tick.
	async_runtime::spawn(async move { check_if_due(&app).await });
}

#[cfg(test)]
mod tests {
	use super::*;

	const HOUR: Duration = Duration::from_secs(60 * 60);
	const MINUTE: Duration = Duration::from_secs(60);

	fn at(offset: Duration) -> SystemTime {
		SystemTime::UNIX_EPOCH + Duration::from_secs(1_790_000_000) + offset
	}

	fn schedule(enabled: bool, period: Option<Duration>) -> UpdateSchedule {
		let mut schedule = UpdateSchedule::new();
		schedule.set(ScheduleSettings {
			enabled,
			period_ms: period.map(|period| period.as_millis() as u64),
		});
		schedule
	}

	#[test]
	fn never_due_while_automatic_checks_are_off() {
		let mut schedule = schedule(false, Some(12 * HOUR));
		schedule.record_unreachable(at(Duration::ZERO));
		assert!(!schedule.is_due(at(30 * 24 * HOUR)));
	}

	#[test]
	fn the_first_timer_check_of_the_process_is_due_right_away() {
		let schedule = schedule(true, Some(12 * HOUR));
		assert!(schedule.is_due(at(Duration::ZERO)));
	}

	#[test]
	fn never_due_without_a_timer_or_a_retry() {
		let schedule = schedule(true, None);
		assert!(!schedule.is_due(at(30 * 24 * HOUR)));
	}

	#[test]
	fn due_once_the_period_has_passed_since_the_last_check() {
		let mut schedule = schedule(true, Some(12 * HOUR));
		schedule.record_check(at(5 * HOUR));
		assert!(!schedule.is_due(at(17 * HOUR - MINUTE)));
		assert!(schedule.is_due(at(17 * HOUR)));
	}

	#[test]
	fn due_right_after_sleeping_through_the_deadline() {
		let mut schedule = schedule(true, Some(24 * HOUR));
		schedule.record_check(at(Duration::ZERO));
		assert!(schedule.is_due(at(30 * HOUR)));
	}

	#[test]
	fn an_unreachable_server_is_retried_before_the_period_ends() {
		let mut schedule = schedule(true, Some(12 * HOUR));
		schedule.record_check(at(HOUR));
		schedule.record_unreachable(at(HOUR));
		assert!(!schedule.is_due(at(HOUR + RETRY_DELAY - MINUTE)));
		assert!(schedule.is_due(at(HOUR + RETRY_DELAY)));

		schedule.record_check(at(HOUR + RETRY_DELAY));
		assert!(!schedule.is_due(at(2 * HOUR)));
	}

	#[test]
	fn an_unreachable_server_is_retried_without_a_timer() {
		let mut schedule = schedule(true, None);
		schedule.record_check(at(Duration::ZERO));
		schedule.record_unreachable(at(Duration::ZERO));
		assert!(schedule.is_due(at(RETRY_DELAY)));
	}

	#[test]
	fn a_failed_retry_is_not_retried_again() {
		let mut schedule = schedule(true, Some(12 * HOUR));
		schedule.record_check(at(Duration::ZERO));
		schedule.record_unreachable(at(Duration::ZERO));

		schedule.record_check(at(RETRY_DELAY));
		schedule.record_unreachable(at(RETRY_DELAY));
		assert!(!schedule.is_due(at(RETRY_DELAY * 3)));
		assert!(schedule.is_due(at(RETRY_DELAY + 12 * HOUR)));
	}

	#[test]
	fn the_next_regular_check_may_be_retried_again() {
		let mut schedule = schedule(true, Some(12 * HOUR));
		schedule.record_check(at(Duration::ZERO));
		schedule.record_unreachable(at(Duration::ZERO));
		schedule.record_check(at(RETRY_DELAY));
		schedule.record_unreachable(at(RETRY_DELAY));

		schedule.record_check(at(12 * HOUR));
		schedule.record_unreachable(at(12 * HOUR));
		assert!(schedule.is_due(at(12 * HOUR + RETRY_DELAY)));
	}

	#[test]
	fn a_running_check_is_not_started_a_second_time() {
		let mut schedule = schedule(true, Some(12 * HOUR));
		assert!(schedule.is_due(at(Duration::ZERO)));

		schedule.in_flight = true;
		assert!(!schedule.is_due(at(Duration::ZERO)));

		schedule.in_flight = false;
		assert!(schedule.is_due(at(Duration::ZERO)));
	}

	#[test]
	fn due_when_the_clock_was_set_back() {
		let mut schedule = schedule(true, Some(12 * HOUR));
		schedule.record_check(at(48 * HOUR));
		assert!(schedule.is_due(at(HOUR)));
	}
}
