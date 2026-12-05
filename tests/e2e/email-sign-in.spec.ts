import { expect, test } from '@playwright/test';

// priya@example.com is an email account of its own, separate from the seeded phone user Priya
// (no account linking yet), so it has no circle and lands on onboarding.
test('demo email signs in with the fixed code and lands on onboarding', async ({ page }) => {
	await page.goto('/sign-in');
	await page.getByRole('button', { name: 'Email', exact: true }).click();
	await page.getByLabel('Email address').fill('not-an-email');
	await page.getByRole('button', { name: 'Send code', exact: true }).click();
	await expect(page.getByRole('alert')).toContainText('Enter an email address');
	await page.getByLabel('Email address').fill('priya@example.com');
	await page.getByRole('button', { name: 'Send code', exact: true }).click();
	await expect(page.getByText('Enter the code we sent to priya@example.com.')).toBeVisible();
	await page.getByLabel('6-digit code').fill('246810');
	await page.getByRole('button', { name: 'Verify and continue' }).click();
	await expect(page).toHaveURL(/\/app\/onboarding$/);
});
