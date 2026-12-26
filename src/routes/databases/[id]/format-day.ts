/** A day as short as can be: the year only when it isn't this one. */
export const formatDay = (at: Date) =>
	at.toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
		year: at.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
	});
