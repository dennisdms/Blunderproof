/** A trimmed text field from a form, or '' when missing. */
export function formText(data: FormData, key: string): string {
	const value = data.get(key);
	return typeof value === 'string' ? value.trim() : '';
}

/** PGN text from a form's `pgn` textarea and/or `file` upload. */
export async function pgnFromForm(data: FormData): Promise<string> {
	const file = data.get('file');
	const upload = file instanceof File && file.size > 0 ? (await file.text()).trim() : '';
	return [formText(data, 'pgn'), upload].filter(Boolean).join('\n\n');
}
