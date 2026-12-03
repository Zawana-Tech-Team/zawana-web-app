/** Acknowledge the public testing notice through its normal button on every load.
 * Notification journeys use this context so they retain control of notification opt-in.
 */
export async function createNoticeContext(browser, options) {
  const context = await browser.newContext(options);
  context.on('page', page => {
    void page.addLocatorHandler(
      page.getByRole('dialog', { name: 'Notice: Website Under Testing', exact: true }),
      async notice => {
        await notice.getByRole('button', { name: 'I understand', exact: true }).click();
      }
    );
  });
  return context;
}

/** Follow the normal dismissal flow when a journey does not test notification opt-in. */
export async function createRegressionContext(browser, options) {
  const context = await createNoticeContext(browser, options);
  context.on('page', page => {
    void page.addLocatorHandler(
      // A booking dialog can cover the prompt. Defer dismissal until it closes.
      page.locator('body').filter({ hasNot: page.getByRole('dialog') }).getByRole('complementary', { name: 'Enable notifications', exact: true }),
      async prompt => {
        // Locator handlers cannot trigger another handler while they are running.
        const notice = page.getByRole('dialog', { name: 'Notice: Website Under Testing', exact: true });
        if (await notice.isVisible()) {
          await notice.getByRole('button', { name: 'I understand', exact: true }).click();
        }
        try {
          await prompt.getByRole('button', { name: 'Not now', exact: true }).click({ timeout: 1000 });
        } catch (error) {
          // A dialog may appear after the handler starts. Yield to its normal actions;
          // dismiss the prompt after the dialog closes instead of deadlocking the test.
          const covered = await page.getByRole('dialog').count() > 0;
          const gone = !await page.getByRole('complementary', { name: 'Enable notifications', exact: true }).isVisible();
          if (error.name !== 'TimeoutError' || (!covered && !gone)) throw error;
        }
      },
      { noWaitAfter: true }
    );
  });
  return context;
}
