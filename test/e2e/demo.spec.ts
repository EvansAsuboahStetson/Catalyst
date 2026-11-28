import { expect, test, type Page } from '@playwright/test';
import jsQR from 'jsqr';

async function openOrganizer(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Organizer', exact: true }).click();
  await page.getByRole('button', { name: 'Sign in as demo organizer' }).click();
  await expect(page.getByRole('combobox', { name: 'Organization' })).toBeVisible();
}

test('AC-002-01 organizer session restores, creates an organization, and revokes on sign out', async ({ page, context, request }) => {
  await openOrganizer(page);
  const original = await context.cookies();
  const credential = original.find((cookie) => cookie.name === 'catalyst_organizer');
  expect(credential?.httpOnly).toBe(true);
  const organization = page.getByRole('combobox', { name: 'Organization' });
  await expect(organization.locator('option:checked')).toHaveText('Demo Organization');
  await page.reload();
  await expect(organization.locator('option:checked')).toHaveText('Demo Organization');
  await page.getByRole('button', { name: 'New organization' }).click();
  await page.getByRole('textbox', { name: 'Organization name' }).fill('Browser demo organization');
  await page.getByRole('button', { name: 'Create organization' }).click();
  await expect(organization.locator('option:checked')).toHaveText('Browser demo organization');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in as demo organizer' })).toBeEnabled();
  expect((await request.get('/v1/session', { headers: { Cookie: credential!.name + '=' + credential!.value } })).status()).toBe(401);
});

test('AC-002-08 and AC-003-01, 04, 10 walk from organizer draft to a separate mobile guest check-in', async ({
  browser, page,
}) => {
  await openOrganizer(page);
  const title = 'Local coffee meetup';
  const entryCode = '592038';
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  await page.getByRole('button', { name: 'Use demo values' }).click();
  await expect(page.getByLabel('Meeting point name')).toHaveValue('Main lobby');
  await page.getByLabel('Event title').fill(title);
  await page.getByLabel('Approve the public meeting point').check();
  await page.getByLabel('Enable Conversation starter').check();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('button', { name: title + ' Draft' })).toBeVisible();
  await page.getByRole('button', { name: 'Add activity zone' }).click();
  await page.getByLabel('Zone name').fill('Trivia lounge');
  await page.getByLabel('Public directions').fill('Beyond the lobby');
  await page.getByLabel('Accessibility information').fill('Step-free access');
  await page.getByLabel('Resource tags, separated by commas').fill('table');
  await page.getByLabel('Approve this public activity zone').check();
  await page.getByRole('button', { name: 'Save zone' }).click();
  await expect(page.getByRole('button', { name: 'Edit Trivia lounge' })).toBeVisible();
  await page.getByRole('button', { name: 'Enable Table trivia' }).click();
  await expect(page.getByRole('button', { name: 'Disable Table trivia' })).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('button', { name: 'Open check-in' }).click();
  await expect(page.getByTestId('check-in-count')).toHaveText('0');
  await page.getByLabel('Entry code (optional)').fill(entryCode);
  await page.getByLabel('Expires in minutes (optional)').fill('10');
  await page.clock.setFixedTime(new Date('2000-01-01T00:00:00Z'));
  const invitationKeys: (string | null)[] = [];
  await page.route('**/v1/events/*/join-invitation', async (route) => {
    invitationKeys.push(await route.request().headerValue('Idempotency-Key'));
    if (invitationKeys.length === 1) {
      const issued = await route.fetch();
      expect(issued.status()).toBe(201);
      await route.fulfill({ status: 201, contentType: 'application/json', body: '{' });
    } else {
      await route.continue();
    }
  });
  await page.getByRole('button', { name: 'Issue guest link' }).click();
  await expect(page.getByRole('alert')).toContainText('Try again');
  await page.getByRole('button', { name: 'Issue guest link' }).click();
  const share = page.getByRole('textbox', { name: 'Guest link', exact: true });
  await expect(page.getByRole('status')).toHaveText(
    'This link was already issued and can’t be shown again. Select Rotate guest link to replace it with a new one.',
  );
  await expect(share).toHaveCount(0);
  expect(invitationKeys[0]).toBeTruthy();
  expect(invitationKeys[1]).toBe(invitationKeys[0]);
  await page.getByRole('button', { name: 'Rotate guest link' }).click();
  await expect(share).toBeVisible();
  expect(invitationKeys[2]).not.toBe(invitationKeys[0]);
  const link = await share.inputValue();
  const qr = page.getByRole('img', { name: 'QR code for the guest link' });
  const png = await qr.evaluate(async (node: HTMLImageElement) => {
    await node.decode();
    const canvas = document.createElement('canvas');
    canvas.width = node.naturalWidth;
    canvas.height = node.naturalHeight;
    const pixels = canvas.getContext('2d')!;
    pixels.drawImage(node, 0, 0);
    return {
      width: canvas.width, height: canvas.height,
      data: Array.from(pixels.getImageData(0, 0, canvas.width, canvas.height).data),
    };
  });
  expect(jsQR(Uint8ClampedArray.from(png.data), png.width, png.height)?.data).toBe(link);

  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: () => Promise.reject(new Error('Clipboard denied')) },
  }));
  await page.getByRole('button', { name: 'Copy guest link' }).click();
  await expect(share).toBeFocused();
  await expect(page.getByRole('status')).toContainText('The link is selected');
  expect(await share.evaluate((node: HTMLInputElement) => node.selectionEnd! - node.selectionStart!)).toBe(link.length);

  const guestContext = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  try {
    const guest = await guestContext.newPage();
    await guest.goto(link);
    await expect(guest.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    const displayName = guest.getByLabel('Display name');
    await expect(displayName).toBeVisible();
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    expect(new URL(guest.url()).hash).toBe('');
    await guest.reload();
    await expect(displayName).toBeVisible();
    await guest.keyboard.press('Tab');
    await expect(guest.getByRole('link', { name: 'Catalyst home' })).toBeFocused();
    await guest.keyboard.press('Tab');
    await expect(displayName).toBeFocused();
    await guest.keyboard.type('Avery');
    await guest.keyboard.press('Tab');
    const codeField = guest.getByLabel('Entry code');
    await expect(codeField).toBeFocused();
    await guest.keyboard.type('000000');
    await guest.keyboard.press('Tab');
    await expect(guest.getByLabel('I am 18 or older.')).toBeFocused();
    await guest.keyboard.press('Space');
    await guest.keyboard.press('Tab');
    await expect(guest.getByLabel('I accept the local demo policy.')).toBeFocused();
    await guest.keyboard.press('Space');
    await guest.keyboard.press('Tab');
    const join = guest.getByRole('button', { name: 'Join and check in' });
    await expect(join).toBeFocused();
    await guest.keyboard.press('Enter');
    await expect(guest.getByRole('alert')).toBeFocused();
    await expect(guest.getByRole('alert')).toContainText('unavailable');
    await codeField.fill(entryCode);
    await join.click();
    await expect(guest.getByRole('heading', { name: 'Checked in' })).toBeVisible();
    await expect(guest.getByRole('status')).toContainText('Your availability stays closed.');
    await guest.reload();
    await expect(guest.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(guest.getByRole('heading', { name: 'Checked in' })).toBeVisible();
    await guest.getByRole('button', { name: 'Open Social Window' }).click();
    await expect(guest.getByText(/Available until/)).toBeVisible();
    await guest.reload();
    await expect(guest.getByText(/Available until/)).toBeVisible();
    await guest.getByRole('button', { name: 'Pause Social Window' }).click();
    await expect(guest.getByText('Availability paused', { exact: true })).toBeVisible();
    await guest.reload();
    await expect(guest.getByText('Availability paused', { exact: true })).toBeVisible();
    await guest.getByRole('button', { name: 'Resume Social Window' }).click();
    await expect(guest.getByText(/Available until/)).toBeVisible();
    await guest.getByRole('button', { name: 'Close Social Window' }).click();
    await expect(guest.getByText('Availability closed', { exact: true })).toBeVisible();
    await expect(guest.getByRole('heading', { name: 'Checked in' })).toBeVisible();
    expect((await guest.request.get(new URL('/v1/organizations', link).href)).status()).toBe(401);
    await page.getByRole('button', { name: 'Refresh event' }).click();
    await expect(page.getByTestId('check-in-count')).toHaveText('1');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await guest.reload();
    await expect(guest.getByRole('heading', { name: 'Checked in' })).toBeVisible();
  } finally {
    await guestContext.close();
  }
});
