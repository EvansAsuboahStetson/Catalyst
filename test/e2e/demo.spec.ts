import { randomUUID } from 'node:crypto';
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

test('walk from organizer draft to guest check-in, Social Windows, and crew consent', async ({
  browser, page,
}) => {
  test.setTimeout(45_000);
  await openOrganizer(page);
  const title = 'Local coffee meetup';
  const entryCode = '592038';
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  await expect(page.getByLabel('Length in minutes')).toHaveValue('120');
  await expect(page.getByLabel('Length in minutes')).toHaveAttribute('max', '1440');
  await expect(page.getByLabel('Start UTC offset', { exact: false })).toBeHidden();
  await page.getByLabel('Time zone', { exact: true }).fill('America/New_York');
  await page.getByLabel('Date', { exact: true }).fill('2026-11-01');
  await page.getByLabel('Start time', { exact: true }).fill('01:30');
  await expect(page.getByLabel('Start UTC offset', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Use demo values' }).click();
  await expect(page.getByLabel('Meeting point name')).toHaveValue('Main lobby');
  await page.getByLabel('Event title').fill(title);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('button', { name: title + ' Draft' })).toBeVisible();
  const publish = page.getByRole('button', { name: 'Publish', exact: true });
  const checklist = page.getByRole('region', { name: 'Before you publish' });
  await expect(checklist).toContainText('Meeting point approved');
  await expect(checklist).toContainText('Enable an activity');
  await expect(publish).toBeDisabled();
  await page.getByRole('button', { name: 'Enable Conversation starter', exact: true }).click();
  await expect(checklist).toContainText('Matching setup incomplete');
  await expect(publish).toBeEnabled();
  await page.getByRole('button', { name: 'Add activity area' }).click();
  await page.getByLabel('Area name').fill('Trivia lounge');
  await page.getByLabel('Directions guests will see').fill('Beyond the lobby');
  await page.getByLabel('Accessibility information').fill('Step-free access');
  await expect(page.getByLabel('Open for the whole event')).toBeChecked();
  await expect(page.getByLabel('Opens in', { exact: false })).toBeHidden();
  await expect(page.getByLabel('Is the route step-free?')).toHaveValue('unknown');
  await page.getByRole('checkbox', { name: 'Tables' }).check();
  await page.getByLabel('Travel time from check-in').selectOption('three-minutes');
  await page.getByLabel('Is the route step-free?').selectOption('yes');
  await page.getByRole('button', { name: 'Save and approve area' }).click();
  await expect(page.getByRole('button', { name: 'Edit Trivia lounge' })).toBeVisible();
  await page.getByRole('button', { name: 'Enable Table trivia' }).click();
  await expect(page.getByRole('button', { name: 'Disable Table trivia' })).toBeVisible();
  await expect(checklist).toContainText('Matching setup ready');
  await page.getByRole('button', { name: 'Edit Trivia lounge' }).click();
  const fit = page.getByRole('region', { name: 'Activity fit' });
  await expect(fit).toContainText('Table trivia · Fits this area');
  await page.getByRole('checkbox', { name: 'Tables' }).uncheck();
  await expect(fit).toContainText('Table trivia · Needs Tables');
  await page.getByRole('button', { name: 'Close area form' }).click();
  await page.getByRole('button', { name: 'Close Trivia lounge', exact: true }).click();
  await page.getByRole('button', { name: 'Edit draft', exact: true }).click();
  await page.getByLabel('Also use Main lobby for activities').check();
  await page.getByLabel('There is accessible seating', { exact: false }).check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(checklist).toContainText('Matching setup ready');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('button', { name: 'Open check-in' }).click();
  await expect(page.getByTestId('check-in-count')).toHaveText('0');
  await page.getByRole('button', { name: 'Guest access', exact: true }).click();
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
    await expect(guest.getByText(/· Checked in$/)).toBeVisible();
    await expect(guest.getByText('Availability closed', { exact: true })).toBeVisible();
    const guestNav = guest.getByRole('navigation', { name: 'Guest sections' });
    for (const [label, target] of [['Activities', '#guest-activities'], ['Safety', '#guest-safety'], ['Hub', '#guest-event']]) {
      await guestNav.getByRole('button', { name: label, exact: true }).click();
      await expect(guest.locator(target)).toBeFocused();
    }
    expect(new URL(guest.url()).hash).toBe('');
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await guest.reload();
    await expect(guest.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(guest.getByText(/· Checked in$/)).toBeVisible();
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
    await expect(guest.getByText(/· Checked in$/)).toBeVisible();
    expect((await guest.request.get(new URL('/v1/organizations', link).href)).status()).toBe(401);
    await page.bringToFront();
    await expect(page.getByTestId('check-in-count')).toHaveText('1', { timeout: 10_000 });

    const secondContext = await browser.newContext();
    try {
      const second = await secondContext.newPage();
      await second.goto(link);
      await second.getByLabel('Display name').fill('Blair');
      await second.getByLabel('Entry code').fill(entryCode);
      await second.getByLabel('I am 18 or older.').check();
      await second.getByLabel('I accept the local demo policy.').check();
      await second.getByRole('button', { name: 'Join and check in' }).click();
      await guest.getByRole('button', { name: 'Create crew' }).click();
      const crew = guest.getByRole('region', { name: 'Crew', exact: true });
      const secondCrew = second.getByRole('region', { name: 'Crew', exact: true });
      const crewCode = await crew.getByRole('textbox', { name: 'Share this crew code' }).inputValue();
      await secondCrew.getByRole('textbox', { name: 'Crew code', exact: true }).fill(crewCode);
      await secondCrew.getByRole('button', { name: 'Join crew' }).click();
      await expect(secondCrew.getByText('2 of 4 members')).toBeVisible();
      await expect(secondCrew.getByRole('button', { name: 'Consent to crew activities' })).toBeHidden();
      await secondCrew.getByRole('button', { name: 'Lock crew', exact: true }).click();
      await expect(secondCrew.getByRole('textbox', { name: 'Share this crew code' })).toBeHidden();

      await guest.getByRole('button', { name: 'Open Social Window' }).click();
      await second.getByRole('button', { name: 'Open Social Window' }).click();
      await crew.getByRole('button', { name: 'Refresh crew' }).click();
      await crew.getByRole('button', { name: 'Consent to crew activities' }).click();
      await expect(crew.getByText('Crew unavailable', { exact: true })).toBeVisible();
      await secondCrew.getByRole('button', { name: 'Refresh crew' }).click();
      await secondCrew.getByRole('button', { name: 'Consent to crew activities' }).click();
      await expect(secondCrew.getByText('Crew available', { exact: true })).toBeVisible();
      await guest.reload();
      await expect(crew.getByText('Crew available', { exact: true })).toBeVisible();
      await guest.bringToFront();
      await expect(guest.locator('#guest-offer').getByRole('heading', { name: 'Conversation starter' })).toBeVisible({ timeout: 12_000 });
      await guestNav.getByRole('button', { name: 'Activities', exact: true }).click();
      await expect(guest.locator('#guest-offer')).toBeFocused();
      await expect(crew).toBeHidden();
      const accept = guest.getByRole('button', { name: 'Accept', exact: true });
      await expect(accept).toBeInViewport();
      const disclosures = guest.locator('.companion-disclosure');
      for (const title of ['Social Window', 'Crew']) {
        const disclosure = disclosures.filter({ has: guest.locator('summary', { hasText: title }) });
        await expect(disclosure).not.toHaveAttribute('open');
        await disclosure.locator('summary').click();
      }
      await guest.waitForResponse((response) => response.url().endsWith('/me') && response.ok());
      await expect(guest.getByRole('button', { name: 'Pause Social Window' })).toBeVisible();
      await expect(crew).toBeVisible();
      await accept.click();
      await expect(guest.getByText('Waiting for your crew to respond.')).toBeVisible();
      await second.bringToFront();
      await second.getByRole('button', { name: 'Accept', exact: true }).click();
      await expect(second.getByText('Activity confirmed', { exact: true })).toBeVisible();
      await expect(second.getByText('Main lobby · Meet by the seating area inside the main entrance.')).toBeVisible();
      await guest.bringToFront();
      await expect(guest.getByText('Activity confirmed', { exact: true })).toBeVisible();

      await guest.getByRole('button', { name: 'I’m here' }).click();
      await expect(guest.getByText('Waiting for your crew to arrive.', { exact: true })).toBeVisible();
      await guest.reload();
      await expect(guest.getByText('Waiting for your crew to arrive.', { exact: true })).toBeVisible();
      await second.bringToFront();
      await second.getByRole('button', { name: 'I’m here' }).click();
      await expect(second.getByText('What brought you here today?')).toBeVisible();
      await second.getByRole('button', { name: 'Mark done' }).click();
      await second.reload();
      await expect(second.getByText('Waiting for your crew to finish.', { exact: true })).toBeVisible();
      await guest.bringToFront();
      await expect(guest.getByText('What brought you here today?')).toBeVisible();
      await guest.getByRole('button', { name: 'Mark done' }).click();
      await expect(guest.getByText('Activity completed.', { exact: true })).toBeVisible();
      await second.bringToFront();
      await expect(second.getByText('Activity completed.', { exact: true })).toBeVisible();

      const completed = guest.getByRole('region', { name: 'Completed activities' });
      const secondCompleted = second.getByRole('region', { name: 'Completed activities' });
      for (const panel of [completed, secondCompleted]) {
        await panel.getByRole('button', { name: 'View completed activities' }).click();
      }
      await completed.getByRole('button', { name: 'Choose to reconnect' }).click();
      await expect(completed.getByText('Private choice saved.')).toBeVisible();
      await secondCompleted.getByRole('button', { name: 'Refresh completed activities' }).click();
      await expect(secondCompleted.getByText('You both chose to reconnect.')).toHaveCount(0);
      await secondCompleted.getByRole('button', { name: 'Choose to reconnect' }).click();
      await expect(secondCompleted.getByText('You both chose to reconnect.')).toBeVisible();
      await completed.getByRole('button', { name: 'Refresh completed activities' }).click();
      await expect(completed.getByText('You both chose to reconnect.')).toBeVisible();
      await secondCompleted.getByRole('button', { name: 'Yes', exact: true }).click();
      await expect(secondCompleted.getByText('Feedback submitted.')).toBeVisible();
      await page.getByRole('button', { name: 'Event summary', exact: true }).click();
      const summary = page.getByRole('region', { name: 'Event summary', exact: true });
      await expect(summary).toContainText('1 of 1 responses');
      await expect(summary).toContainText('1 of 2 eligible');
      const refreshSummary = summary.getByRole('button', { name: 'Refresh summary' });
      const analyticsRoute = '**/analytics';
      await page.route(analyticsRoute, async (route) => {
        const response = await route.fetch();
        const metrics = await response.json() as { feedbackResponses: number };
        try {
          if (metrics.feedbackResponses === 2) {
            await expect(summary).toContainText('1 of 2 eligible');
          }
        } finally {
          await route.fulfill({ response });
        }
      });
      await completed.getByRole('button', { name: 'Yes', exact: true }).click();
      await expect(completed.getByText('Feedback submitted.')).toBeVisible();
      await expect(summary).toContainText('2 of 2 eligible', { timeout: 10_000 });
      await page.unroute(analyticsRoute);
      await expect(refreshSummary).toBeEnabled();
      await expect(page.getByRole('heading', { name: 'Activity settings' })).toBeHidden();
      await page.getByRole('button', { name: 'Overview', exact: true }).click();


      const safety = second.getByRole('region', { name: 'Guest safety' });
      await safety.getByRole('button', { name: 'Report a concern or manage blocks' }).click();
      await safety.getByLabel('Category').selectOption('accessibility');
      await safety.getByLabel('What happened? (optional)').fill('Synthetic staging concern');
      await safety.getByRole('button', { name: 'Send report' }).click();
      await expect(safety.getByText('Report sent.')).toBeVisible();
      second.once('dialog', (dialog) => void dialog.accept());
      await safety.getByRole('button', { name: 'Block', exact: true }).click();
      await expect(safety.getByRole('button', { name: 'Unblock', exact: true })).toBeVisible();
      await safety.getByRole('button', { name: 'Unblock', exact: true }).click();
      await expect(safety.getByRole('button', { name: 'Block', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Safety', exact: true }).click();
      await page.getByRole('button', { name: 'View reports' }).click();
      await expect(page.getByText('Synthetic staging concern')).toBeVisible();

      await second.getByRole('button', { name: 'Pause Social Window' }).click();
      await expect(secondCrew.getByText('Crew unavailable', { exact: true })).toBeVisible();
      await second.getByRole('button', { name: 'Resume Social Window' }).click();
      await expect(secondCrew.getByText('Crew available', { exact: true })).toBeVisible();
      await secondCrew.getByRole('button', { name: 'Withdraw crew consent' }).click();
      await expect(secondCrew.getByText('Crew unavailable', { exact: true })).toBeVisible();
      await expect(secondCrew.getByText('2 of 4 members')).toBeVisible();
      await expect(second.getByText(/· Checked in$/)).toBeVisible();
      await secondCrew.getByRole('button', { name: 'Unlock to add members' }).click();
      await crew.getByRole('button', { name: 'Refresh crew' }).click();
      await expect(crew.getByText('The crew changed. You can consent again once the crew is locked.')).toBeVisible();
      await expect(crew.getByRole('textbox', { name: 'Share this crew code' })).not.toHaveValue(crewCode);
      await page.getByRole('button', { name: 'Refresh event' }).click();
      await expect(page.getByTestId('check-in-count')).toHaveText('2');

      await expect(page.getByLabel('Find checked-in guest')).toHaveCount(0);
      const hostedOrganizer = await page.context().newPage();
      try {
        // Exercise the hosted UI against the existing disposable check-in API.
        await hostedOrganizer.route('**/runtime-config.json', async (route) => {
          const response = await route.fetch();
          await route.fulfill({
            response, json: { ...await response.json(), hostedCheckInEnabled: true },
          });
        });
        await hostedOrganizer.goto('/organizer');
        await hostedOrganizer.getByRole('button', { name: title + ' Live' }).click();
        await hostedOrganizer.getByRole('button', { name: 'Safety', exact: true }).click();
        const query = hostedOrganizer.getByLabel('Find checked-in guest');
        const search = hostedOrganizer.getByRole('button', { name: 'Search', exact: true });
        await query.fill('blai');
        await search.click();
        const match = hostedOrganizer.getByRole('listitem').filter({ hasText: 'Blair' });
        await expect(match).toContainText('Checked in');
        const revoke = match.getByRole('button', { name: 'Revoke check-in', exact: true });
        hostedOrganizer.once('dialog', async (dialog) => {
          expect(dialog.message()).toContain('Revoke check-in for Blair');
          await dialog.dismiss();
        });
        await revoke.click();
        await expect(hostedOrganizer.getByTestId('check-in-count')).toHaveText('2');

        hostedOrganizer.once('dialog', (dialog) => void dialog.accept());
        await revoke.click();
        await expect(hostedOrganizer.getByTestId('check-in-count')).toHaveText('1');
        await query.fill('blai');
        await search.click();
        await expect(hostedOrganizer.getByText('No checked-in guests match your search.')).toBeVisible();
      } finally {
        await hostedOrganizer.close();
      }
      await completed.getByRole('button', { name: 'Refresh completed activities' }).click();
      await expect(completed.getByRole('heading', { name: 'Conversation starter' })).toBeVisible();
      await expect(completed.getByText('You both chose to reconnect.')).toHaveCount(0);
      await secondCrew.getByRole('button', { name: 'Leave crew' }).click();
      await expect(secondCrew).toBeHidden();
      await expect(second.getByRole('button', { name: 'Join and check in' })).toBeHidden();
    } finally {
      await secondContext.close();
    }
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await guest.reload();
    await expect(guest.getByText(/· Checked in$/)).toBeVisible();
  } finally {
    await guestContext.close();
  }
});

test('AC-006-06 offers and completes Table trivia with Conversation starter disabled', async ({ browser, page }) => {
  test.setTimeout(45_000);
  await openOrganizer(page);
  const title = 'Table trivia walkthrough';
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  await page.getByRole('button', { name: 'Use demo values' }).click();
  await page.getByLabel('Event title').fill(title);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('button', { name: 'Enable Conversation starter', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Enable Table trivia' }).click();

  await page.getByRole('button', { name: 'Add activity area' }).click();
  await page.getByLabel('Area name').fill('Trivia table');
  await page.getByLabel('Directions guests will see').fill('At the table next to the lobby');
  await page.getByLabel('Accessibility information').fill('Step-free access');
  await page.getByLabel('Travel time from check-in').selectOption('one-minute');
  await page.getByLabel('Is the route step-free?').selectOption('yes');
  await page.getByRole('button', { name: 'Save and approve area' }).click();
  await expect(page.getByText('Add an activity area with the required resources. Table trivia needs a table.')).toBeVisible();
  await page.getByRole('button', { name: 'Edit Trivia table' }).click();
  await page.getByRole('checkbox', { name: 'Tables' }).check();
  await page.getByRole('button', { name: 'Save area', exact: true }).click();
  await expect(page.getByText('Matching setup ready', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('button', { name: 'Open check-in' }).click();
  await page.getByRole('button', { name: 'Guest access', exact: true }).click();
  await page.getByRole('button', { name: 'Issue guest link' }).click();
  const link = await page.getByRole('textbox', { name: 'Guest link', exact: true }).inputValue();

  const firstContext = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const secondContext = await browser.newContext();
  try {
    const first = await firstContext.newPage();
    const second = await secondContext.newPage();
    for (const [guest, name] of [[first, 'Avery'], [second, 'Blair']] as const) {
      await guest.goto(link);
      await guest.getByLabel('Display name').fill(name);
      await guest.getByLabel('I am 18 or older.').check();
      await guest.getByLabel('I accept the local demo policy.').check();
      await guest.getByRole('button', { name: 'Join and check in' }).click();
      await guest.getByText('30 min', { exact: true }).click();
      await guest.getByRole('button', { name: 'Open Social Window' }).click();
    }

    await first.getByRole('button', { name: 'Create crew' }).click();
    const code = await first.getByRole('textbox', { name: 'Share this crew code' }).inputValue();
    await second.getByRole('textbox', { name: 'Crew code', exact: true }).fill(code);
    await second.getByRole('button', { name: 'Join crew' }).click();
    await second.getByRole('button', { name: 'Lock crew', exact: true }).click();
    await first.getByRole('button', { name: 'Refresh crew' }).click();
    for (const guest of [first, second]) {
      await guest.getByRole('button', { name: 'Consent to crew activities' }).click();
    }
    const question = 'Which planet is known as the Red Planet?';
    for (const guest of [first, second]) {
      await guest.bringToFront();
      await expect(guest.locator('#guest-offer').getByRole('heading', { name: 'Table trivia' })).toBeVisible({ timeout: 12_000 });
      await expect(guest.getByText(question, { exact: false })).toBeHidden();
      await guest.getByRole('button', { name: 'Accept', exact: true }).click();
    }
    for (const guest of [first, second]) {
      await guest.bringToFront();
      await expect(guest.getByText('Trivia table · At the table next to the lobby')).toBeVisible();
      await guest.getByRole('button', { name: 'I’m here' }).click();
    }
    for (const guest of [first, second]) {
      await guest.bringToFront();
      await expect(guest.getByText(question, { exact: false })).toBeVisible();
      await guest.getByRole('button', { name: 'Mark done' }).click();
    }
    await expect(second.getByText('Activity completed.', { exact: true })).toBeVisible();
    await first.bringToFront();
    await expect(first.getByText('Activity completed.', { exact: true })).toBeVisible();
  } finally {
    await Promise.all([firstContext.close(), secondContext.close()]);
  }
});

async function openLiveEvent(page: Page) {
  await page.clock.install();
  await openOrganizer(page);
  const title = 'Scheduled close ' + randomUUID();
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  await page.getByRole('button', { name: 'Use demo values' }).click();
  await page.getByLabel('Event title').fill(title);
  await page.getByLabel('Also use Main lobby for activities').check();
  await page.getByLabel('There is accessible seating', { exact: false }).check();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('button', { name: 'Enable Conversation starter', exact: true }).click();
  await expect(page.getByText('Matching setup ready', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('button', { name: 'Open check-in' }).click();
  const live = page.getByRole('button', { name: title + ' Live' });
  await expect(live).toBeVisible();
  return title;
}

test('organizer badges switch from Live to Check-in closed at the scheduled end', async ({ page }) => {
  const title = await openLiveEvent(page);

  // Advance the browser's elapsed time by the full demo event without changing the database clock.
  await page.clock.fastForward(2 * 60 * 60_000);
  await expect(page.getByRole('button', { name: title + ' Check-in closed' })).toBeVisible();
  await expect(page.getByRole('region', { name: title }).getByText('Check-in closed', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'End event' })).toBeEnabled();
});

for (const status of [401, 404]) {
  test(`live refresh stops after a ${status} response`, async ({ page }) => {
    await openLiveEvent(page);
    let requests = 0;
    await page.route(/\/v1\/events\/[a-f0-9-]+$/, async (route) => {
      requests++;
      await route.fulfill({ status, json: {} });
    });
    const response = page.waitForResponse((res) => res.status() === status);
    await page.clock.fastForward(5_000);
    await response;
    // Let the first response settle before advancing past additional refresh intervals.
    await page.clock.runFor(1);
    await page.clock.fastForward(15_000);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(requests).toBe(1);

    await page.getByRole('button', { name: 'Refresh event' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect(requests).toBe(2);
  });
}

test('one-person capacity explains the publish blocker and opens the correct editor', async ({ page }) => {
  await openOrganizer(page);
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  await page.getByRole('button', { name: 'Use demo values' }).click();
  await page.getByLabel('Meeting point name').fill('Foya');
  await page.getByLabel('Event capacity').fill('1');
  await page.getByLabel('Meeting point capacity').fill('1');
  await expect(page.getByText('Activities need at least 2 people.', { exact: true })).toBeVisible();
  await page.getByLabel('Also use Foya for activities').check();
  await page.getByLabel('There is accessible seating', { exact: false }).check();
  await page.getByRole('button', { name: 'Save draft' }).click();

  await page.getByRole('button', { name: 'Add activity area' }).click();
  await page.getByLabel('Area name').fill('Port');
  await page.getByLabel('Directions guests will see').fill('Next to the lobby');
  await page.getByLabel('Accessibility information').fill('Step-free access');
  await expect(page.getByRole('region', { name: 'Activity fit' })).toContainText('Needs 2 spaces');
  await page.getByRole('button', { name: 'Save and approve area' }).click();

  await page.getByRole('button', { name: 'Enable Conversation starter', exact: true }).click();
  const checklist = page.getByRole('region', { name: 'Before you publish' });
  await expect(checklist).toContainText('Conversation starter needs room for 2. Foya has 1 space. Port has 1 space. The event allows 1 guest.');
  const capacityBlocker = checklist.getByRole('listitem').filter({ hasText: 'Foya has 1 space.' });
  await expect(capacityBlocker.getByRole('link', { name: 'Review activity areas' })).toBeVisible();
  await capacityBlocker.getByRole('button', { name: 'Edit draft capacity' }).click();
  await expect(page.getByRole('heading', { name: 'Edit draft', exact: true })).toBeVisible();
});

test('new event capacity warning uses the organizer session’s activity minimum', async ({ page }) => {
  await page.route('**/v1/local/organizer-session', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), minimumActivityGroupSize: 3 } });
  });
  await openOrganizer(page);
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  await page.getByLabel('Event capacity').fill('2');
  await expect(page.getByText('Activities need at least 3 people.', { exact: true })).toBeVisible();
});

test('Organizer views keep event controls in their own sections on desktop and mobile', async ({ page }, testInfo) => {
  await openLiveEvent(page);
  for (const [width, height] of [[1440, 1000], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const nav = page.getByRole('navigation', { name: 'Event sections' });
    for (const [label, content] of [
      ['Overview', page.getByRole('heading', { name: 'Event details' })],
      ['Setup', page.getByRole('heading', { name: 'Activity settings' })],
      ['Guest access', page.getByRole('button', { name: 'Issue guest link' })],
      ['Safety', page.getByRole('button', { name: 'View reports' })],
      ['Event summary', page.getByRole('button', { name: 'Refresh summary' })],
    ] as const) {
      const select = nav.getByRole('button', { name: label, exact: true });
      await select.focus();
      await page.keyboard.press('Enter');
      await expect(select).toHaveAttribute('aria-pressed', 'true');
      await expect(content).toBeVisible();
      if (label === 'Event summary') {
        await expect(page.getByText('No feedback yet.')).toBeVisible();
        await page.getByRole('button', { name: 'Check matching status' }).click();
        const matchingStatus = page.getByRole('region', { name: 'Activity matching' }).getByRole('status');
        await expect(matchingStatus.getByText('No eligible crews are waiting for an offer.', { exact: true })).toBeVisible();
        await expect(matchingStatus.locator('time')).toHaveText(/^\d/);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: testInfo.outputPath(width + '-' + label.toLowerCase().replaceAll(' ', '-') + '.png'), fullPage: true });
    }
  }
});
