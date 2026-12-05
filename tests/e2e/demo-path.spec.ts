import { expect, test, type Page } from '@playwright/test';
import { renderRecordPdf, syntheticRecords } from '../../scripts/synthetic/records';

// MASTER_PROMPT section 14: the demo path, on the `phone` and `laptop` projects. The web server
// seeds the synthetic circle without the discharge summary (playwright.config.ts); Priya uploads
// it here and the demo fallback reads it from scripts/seed-facts.json.

const PRIYA = '+919000000001';
const DEMO_OTP = '246810';
const DISCHARGE = 'hospital-a-discharge-summary-2025-03';

/** Navigates and waits for the dev server to finish loading modules, so forms are hydrated. */
async function open(page: Page, url: string) {
	const response = await page.goto(url);
	await page.waitForLoadState('networkidle');
	return response;
}

async function signIn(page: Page, phone: string) {
	await open(page, '/sign-in?next=%2Fapp');
	await page.getByLabel('Mobile number').fill(phone);
	await page.getByRole('button', { name: 'Send code' }).click();
	await page.getByLabel('6-digit code').fill(DEMO_OTP);
	await page.getByRole('button', { name: 'Verify and continue' }).click();
	await expect(page).toHaveURL(/\/app$/);
}

test('the demo path: upload, review, brief, share, clinician view, revoke, emergency card', async ({
	page,
	browser
}, testInfo) => {
	test.setTimeout(180_000);
	page.on('dialog', (dialog) => dialog.accept());
	const label = `Hospital E ER ${testInfo.project.name} ${Date.now()}`;

	// 1. Sign in as Priya with the demo OTP.
	await signIn(page, PRIYA);

	// 2. Upload 3 pages (a three-page synthetic discharge summary).
	const record = syntheticRecords.find((item) => item.key === DISCHARGE)!;
	await open(page, '/app/upload');
	await page.locator('input[type="file"][accept*="application/pdf"]').setInputFiles({
		name: `${DISCHARGE}.pdf`,
		mimeType: 'application/pdf',
		buffer: Buffer.from(await renderRecordPdf(record))
	});
	await page.getByRole('button', { name: 'Upload and read' }).click();
	await expect(page).toHaveURL(/\/app\/documents\/[0-9a-f-]{36}\?uploaded=1/, { timeout: 60_000 });
	await expect(page.getByText('Page 1 / 3')).toBeVisible();
	await expect(page.getByText('Tab. Clopidogrel').first()).toBeVisible();

	// 3. Confirm 2 review items.
	await open(page, '/app/review');
	const confirm = page.getByRole('button', { name: 'Confirm', exact: true });
	const before = await confirm.count();
	expect(before).toBeGreaterThanOrEqual(2);
	for (const left of [before - 1, before - 2]) {
		await confirm.first().click();
		await expect(confirm).toHaveCount(left);
	}

	// 4. Tick "Taking today?".
	await open(page, '/app/medicines');
	await expect(page.getByRole('heading', { name: 'Taking today?' })).toBeVisible();
	const taking = page.getByRole('button', { name: 'Yes, taking' });
	const unticked = await taking.count();
	expect(unticked).toBeGreaterThan(0);
	await taking.first().click();
	await expect(taking).toHaveCount(unticked - 1);

	// 5. The voice note: recording needs a microphone, so the transcript is typed (the same field
	// the transcription fills for the caregiver to edit).
	await open(page, '/app/brief');
	await page
		.getByLabel('Note', { exact: true })
		.fill('Appa fell in the bathroom at 9 pm. Speech slurred.');
	await page.getByRole('button', { name: /Save tonight/ }).click();
	await expect(page.getByText(/Last saved/)).toBeVisible();
	await page.reload();
	await expect(page.getByText('Appa fell in the bathroom at 9 pm.').first()).toBeVisible();

	// 6. Generate the brief (the one-page PDF).
	await expect(page.getByText(/Clopi/i).first()).toBeVisible();
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download PDF' }).click();
	expect((await download).suggestedFilename()).toMatch(/\.pdf$/);

	// 7. Create a share (brief and the source pages it cites).
	await open(page, '/app/share');
	await page.getByLabel('Label (where it is going)').fill(label);
	await page.getByLabel('Brief and the source pages it cites').check();
	await page.getByRole('button', { name: 'Create link' }).click();
	await expect(page.getByText('Link ready')).toBeVisible();
	const url = await page.getByLabel('Share link').inputValue();
	const pin = (await page.locator('p.font-mono').first().textContent())!.trim();
	expect(url).toMatch(/\/s\/[A-Za-z0-9_-]{40,}$/);
	expect(pin).toMatch(/^\d{4}$/);

	// 8. Open /s/<token> in a new context (the clinician's phone: no account, no cookies).
	const clinicianContext = await browser.newContext();
	const clinician = await clinicianContext.newPage();
	await open(clinician, url);

	// 9. A wrong PIN, then the right PIN.
	const wrong = pin === '0000' ? '1111' : '0000';
	await clinician.getByLabel('Enter the 4-digit PIN').fill(wrong);
	await clinician.getByRole('button', { name: 'Open brief' }).click();
	await expect(clinician.getByRole('alert')).toContainText('Wrong PIN');
	await clinician.getByLabel('Enter the 4-digit PIN').fill(pin);
	await clinician.getByRole('button', { name: 'Open brief' }).click();
	await expect(clinician.getByRole('button', { name: 'Mark reviewed' })).toBeVisible();

	// 10. Open the source of the clopidogrel line (the page streams through the share session).
	// The sr-only span is absolutely positioned (so block-level), which puts a space before ':'.
	const source = clinician.getByRole('link', { name: /Show source\s*:.*clopi/i }).first();
	const href = await source.getAttribute('href');
	expect(href).toMatch(/\/s\/.+\/file\/[0-9a-f-]{36}$/);
	const page1 = await clinician.request.get(new URL(href!, url).href);
	expect(page1.status()).toBe(200);
	expect(page1.headers()['content-type']).toMatch(/application\/pdf|image\//);

	// 11. Mark reviewed and add a note back.
	await clinician.getByRole('button', { name: 'Mark reviewed' }).click();
	await expect(clinician.getByText('Marked reviewed. Thank you.')).toBeVisible();
	await clinician
		.getByLabel('Note (up to 1000 characters)')
		.fill('CT done in ER. Admitted to neurology.');
	await clinician.getByRole('button', { name: 'Send note' }).click();
	await expect(clinician.getByText(/Note sent/)).toBeVisible();

	// 12. Back as Priya: the access log and the alert.
	await open(page, '/app/share');
	const share = page
		.getByRole('listitem')
		.filter({ has: page.getByRole('heading', { name: label }) });
	await share.getByText(/Access log/).click();
	await expect(share.getByText('Opened').first()).toBeVisible();
	await expect(page.getByText(/brief was opened at/).first()).toBeVisible();

	// 13. Revoke the share; the link returns 410.
	await share.getByRole('button', { name: 'Revoke' }).click();
	await expect(share.getByText('Revoked', { exact: true })).toBeVisible();
	const gone = await open(clinician, url);
	expect(gone?.status()).toBe(410);
	await expect(clinician.getByText('This link has expired')).toBeVisible();
	await clinicianContext.close();

	// 14. Open the emergency card.
	await open(page, '/app/emergency-card');
	const rotate = page.getByRole('button', { name: 'Rotate QR' });
	if (await rotate.isVisible()) await rotate.click();
	else await page.getByRole('button', { name: 'Create card' }).click();
	const cardLink = page.getByRole('link', { name: 'Open card' });
	await expect(cardLink).toBeVisible();
	await open(page, (await cardLink.getAttribute('href'))!);
	await expect(page).toHaveURL(/\/e\/[A-Za-z0-9_-]+$/);
	await expect(page.getByText('S. Raman').first()).toBeVisible();
});

test('every screen in the navigation opens without an error', async ({ page }, testInfo) => {
	await signIn(page, PRIYA);
	if (testInfo.project.name === 'phone') await page.getByRole('button', { name: 'More' }).click();
	const hrefs = await page
		.locator('nav a[href^="/app"]')
		.evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute('href')!))]);
	expect(hrefs.length).toBeGreaterThanOrEqual(15);
	for (const href of hrefs) {
		const response = await open(page, href);
		expect(response?.status(), href).toBeLessThan(400);
		await expect(page.locator('h1').first(), href).toBeVisible();
	}
});
