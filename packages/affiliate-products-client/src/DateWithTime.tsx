import { formatDate, formatDateTime } from './formatDate';

/** A date as the lists show it, such as 27 Oct 2026, with its time on hover. */
export const DateWithTime = ({ date }: { date: string | number }) => (
	<time dateTime={new Date(date).toISOString()} title={formatDateTime(date)}>
		{formatDate(date)}
	</time>
);
