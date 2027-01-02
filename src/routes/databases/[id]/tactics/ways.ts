/** What the positions are narrowed to: missed by either side, or played against the player. */
export type Way = 'missed' | 'allowed';

export const WAYS: { id: Way; label: string }[] = [
	{ id: 'missed', label: 'Missed' },
	{ id: 'allowed', label: 'Allowed' }
];
