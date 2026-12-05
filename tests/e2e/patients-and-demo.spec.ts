import { expect, test, type Page } from '@playwright/test';

// The two-patient family (scripts/seed-demo.ts) and the open demo sign-in (DEMO_MODE), on the
// `phone` and `laptop` projects.

const DEMO_OTP = '246810';

/** Navigates and waits for the dev server to finish loading modules, so forms are hydrated. */
async function open(page: Page, url: string) {
	await page.goto(url);
	await page.waitForLoadState('networkidle');
}

async function signIn(page: Page, phone: string) {
	await open(page, '/sign-in?next=%2Fapp');
	await page.getByLabel('Mobile number').fill(phone);
	await page.getByRole('button', { name: 'Send code' }).click();
	await page.getByLabel('6-digit code').fill(DEMO_OTP);
	await page.getByRole('button', { name: 'Verify and continue' }).click();
}

test('every page shows the demo banner', async ({ page }) => {
	for (const url of ['/', '/sign-in']) {
		await open(page, url);
		await expect(page.getByTestId('demo-banner')).toContainText(
			'Any mobile number signs in with code 246810.'
		);
	}
});

test('an invalid mobile number shows the inline error and sends nothing', async ({ page }) => {
	await open(page, '/sign-in');
	for (const bad of ['12345', '+44 20 7946 0958', '98765 432101']) {
		await page.getByLabel('Mobile number').fill(bad);
		await page.getByRole('button', { name: 'Send code' }).click();
		await expect(page.getByRole('alert')).toHaveText(
			'Enter a 10-digit mobile number, or +91 followed by 10 digits.'
		);
		await expect(page.getByLabel('6-digit code')).toHaveCount(0);
	}
});

test('any valid mobile number signs in with the demo code', async ({ page }) => {
	// Not a seeded number: a new account, so it lands on onboarding.
	await signIn(page, '98765 43210');
	await expect(page).toHaveURL(/\/app\/onboarding$/);
	await expect(page.getByTestId('demo-banner')).toBeVisible();
});

test('Priya switches between her two patients', async ({ page }, testInfo) => {
	await signIn(page, '+919000000001');
	await expect(page).toHaveURL(/\/app$/);
	await expect(page.getByRole('heading', { name: 'S. Raman' })).toBeVisible();

	const switcher = async () => {
		if (testInfo.project.name === 'phone') await page.getByRole('button', { name: 'More' }).click();
		return page.getByRole('region', { name: 'Switch patient' });
	};
	let region = await switcher();
	await expect(region.getByText('S. Raman')).toBeVisible();
	await expect(region.getByRole('link', { name: 'Add another patient' })).toBeVisible();
	await region.getByRole('button', { name: /R\. Lakshmi/ }).click();
	await expect(page).toHaveURL(/\/app$/);
	await expect(page.getByRole('heading', { name: 'R. Lakshmi' })).toBeVisible();

	// The selection holds across pages: her records, not his.
	await open(page, '/app/documents');
	await expect(
		page.getByText('lakshmi-endocrinologist-e-consultation-2026-02').first()
	).toBeVisible();
	await expect(page.getByText('neurologist-c-consultation-2025-06')).toHaveCount(0);

	region = await switcher();
	await region.getByRole('button', { name: /S\. Raman/ }).click();
	await expect(page.getByRole('heading', { name: 'S. Raman' })).toBeVisible();
});
