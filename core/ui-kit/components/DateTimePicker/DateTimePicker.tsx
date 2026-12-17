import DateUtils, { fromWallClock, type TimeZone, toWallClock } from "@core-ui/utils/dateUtils";
import { Calendar } from "@ui-kit/Calendar";
import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";
import { Popover, PopoverContent, PopoverTriggerButton } from "@ui-kit/Popover";
import dayjs from "dayjs";
import { useState } from "react";

const toCalendarDay = (date: string): Date | undefined => {
	const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
	return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
};

export interface DatePickerProps {
	/** `YYYY-MM-DD`, empty when no day is picked. */
	value: string;
	onChange: (value: string) => void;
	/** Days before it cannot be picked. */
	fromDay?: Date;
	placeholder?: string;
}

/** A day picked from a calendar under an outline button. */
export const DatePicker = ({ value, onChange, fromDay, placeholder }: DatePickerProps) => {
	const [open, setOpen] = useState(false);
	const selected = toCalendarDay(value);
	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTriggerButton
				className="w-full justify-start"
				containerClassName="w-full justify-start"
				variant="outline"
			>
				<Icon icon="calendar" />
				{selected ? DateUtils.formatDate(selected) : placeholder}
				<Icon className="ml-auto" icon="chevron-down" />
			</PopoverTriggerButton>
			<PopoverContent className="p-0 w-auto">
				<Calendar
					defaultMonth={selected}
					disabled={fromDay ? { before: fromDay } : undefined}
					mode="single"
					onSelect={(day) => {
						if (!day) return;
						onChange(dayjs(day).format("YYYY-MM-DD"));
						setOpen(false);
					}}
					selected={selected}
				/>
			</PopoverContent>
		</Popover>
	);
};

export interface DateTimePickerProps {
	/** The moment; `null` while the date or the time is empty. */
	value: Date | null;
	onChange: (value: Date | null) => void;
	/** The clock the date and time are entered on. */
	timeZone?: TimeZone;
	/** Days before this moment's day on that clock cannot be picked. */
	min?: Date;
	/** Of the time field: a `Field` label points at it. */
	id?: string;
}

/** A day and a time on one clock, side by side. */
export const DateTimePicker = ({ value, onChange, timeZone, min, id }: DateTimePickerProps) => {
	const [parts, setParts] = useState(() => (value ? toWallClock(value, timeZone) : { date: "", time: "" }));

	// A moment set from outside (another schedule, another zone) replaces what is shown; a half-typed one stays.
	// Compared on the clock, not as moments: a repeated hour names two moments, and seconds are not shown.
	const wall = value ? toWallClock(value, timeZone) : null;
	if (wall && (wall.date !== parts.date || wall.time !== parts.time)) setParts(wall);

	const change = (next: { date: string; time: string }) => {
		setParts(next);
		onChange(fromWallClock(next.date, next.time, timeZone));
	};

	return (
		<div className="grid grid-cols-2 gap-2">
			<DatePicker
				fromDay={min ? toCalendarDay(toWallClock(min, timeZone).date) : undefined}
				onChange={(date) => change({ ...parts, date })}
				value={parts.date}
			/>
			<Input
				id={id}
				onChange={(e) => change({ ...parts, time: e.target.value })}
				type="time"
				value={parts.time}
			/>
		</div>
	);
};
