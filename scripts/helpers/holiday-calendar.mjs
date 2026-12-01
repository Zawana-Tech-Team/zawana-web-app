/** Navigate the actual calendar, including fixtures crossing a month/year boundary. */
export async function showHolidayMonth(manager, date) {
  const target = date.slice(0, 7);
  for (let attempt = 0; attempt < 24; attempt++) {
    const firstDay = manager.getByRole('button', { name: /^Holiday date \d{4}-\d{2}-\d{2}/ }).first();
    const label = await firstDay.getAttribute('aria-label');
    const current = label?.match(/\d{4}-\d{2}/)?.[0];
    if (!current) throw new Error('Holiday calendar month is unavailable');
    if (current === target) return;
    await manager.getByRole('button', {
      name: current < target ? 'Next holiday month' : 'Previous holiday month', exact: true
    }).click();
  }
  throw new Error(`Holiday fixture month ${target} is outside the test range`);
}
