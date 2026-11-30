/** Follow the normal dismissal flow when a journey does not test notification opt-in.
 * Notification-specific journeys create their own contexts and exercise the prompt.
 */
export async function createRegressionContext(browser, options) {
  const context = await browser.newContext(options);
  context.on('page', page => {
    void page.addLocatorHandler(
      page.getByRole('complementary', { name: 'Enable notifications', exact: true }),
      async prompt => {
        await prompt.getByRole('button', { name: 'Not now', exact: true }).click();
      }
    );
  });
  return context;
}
