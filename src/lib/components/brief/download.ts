/** Saves a Blob as a file through a temporary object URL (browser only). */
export function saveBlob(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * POSTs a form to a same-app endpoint that answers with a file, and saves it. Returns an error
 * message to show (the endpoint's safe message when it sent one), or null on success.
 */
export async function postForFile(
	path: string,
	body: FormData,
	filename: string,
	fallback: string
): Promise<string | null> {
	try {
		const response = await fetch(path, { method: 'POST', body });
		if (!response.ok) {
			const payload = (await response.json().catch(() => null)) as { message?: string } | null;
			return payload?.message ?? fallback;
		}
		saveBlob(await response.blob(), filename);
		return null;
	} catch {
		return fallback;
	}
}
