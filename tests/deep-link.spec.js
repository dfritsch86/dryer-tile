const { test, expect } = require('./test.js');
const { URL } = require('./home.js');

test('Dryer deep link opens on load and can be reused on the same view', async ({ card, page }) => {
  await card.open('laundry', '?keep=1#laundry-details');
  await expect(card.row('Device')).toBeVisible();
  await expect(page).toHaveURL(/laundry\?keep=1$/);
  await page.keyboard.press('Escape');
  await expect(card.dialog).toHaveCount(0);
  await page.evaluate(() => { location.hash = 'laundry-details'; });
  await expect(card.row('Device')).toBeVisible();
  await page.goBack();
  await expect(card.dialog).toHaveCount(0);
  await expect(page).toHaveURL(/laundry\?keep=1$/);
  await page.evaluate(() => {
    history.pushState(history.state, '', '#laundry-details');
    window.dispatchEvent(new Event('location-changed'));
  });
  await expect(card.row('Device')).toBeVisible();
});

test('Dryer deep link follows dashboard navigation and Back', async ({ card, page }) => {
  await page.goto(URL + '/test-rooms/links');
  await page.getByText('Show dryer', { exact: true }).click();
  await expect(card.row('Device')).toBeVisible();
  await page.goBack();
  await expect(card.dialog).toHaveCount(0);
  await expect(page).toHaveURL(/laundry$/);
  await page.goBack();
  await expect(page).toHaveURL(/links$/);
});

test('Dryer deep link leaves unrelated and unconfigured hashes alone', async ({ card, page }) => {
  await card.open('home', '#laundry-details');
  await expect(page).toHaveURL(/#laundry-details$/);
  await expect(card.dialog).toHaveCount(0);
  await card.open('laundry', '#other');
  await expect(page).toHaveURL(/#other$/);
  await expect(card.dialog).toHaveCount(0);
});

test('Dryer deep link is editable under Content', async ({ card, page }) => {
  await card.edit('laundry');
  const content = card.section('Content');
  await content.locator('#summary').click();
  const field = content.locator('ha-selector-text input').last();
  await expect(field).toHaveValue('laundry-details');
  await field.fill('second-dryer');
  await field.blur();
  await expect.poll(() => page.locator('dryer-tile-editor').evaluate(editor => editor._config.deep_link)).toBe('second-dryer');
});
