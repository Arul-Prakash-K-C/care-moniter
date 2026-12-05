import { expect, test } from '@playwright/test';

test('landing page loads', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(page.getByText('all patient data shown is synthetic')).toBeVisible();
});

test('demo owner signs in with the fixed code and lands in the seeded circle', async ({ page }) => {
	await page.goto('/app');
	await expect(page).toHaveURL(/\/sign-in\?next=%2Fapp/);
	await page.getByLabel('Mobile number').fill('+919000000001');
	await page.getByRole('button', { name: 'Send code' }).click();
	await page.getByLabel('6-digit code').fill('246810');
	await page.getByRole('button', { name: 'Verify and continue' }).click();
	// The e2e database is seeded (playwright.config.ts), so Priya already has her circle.
	await expect(page).toHaveURL(/\/app$/);
});
