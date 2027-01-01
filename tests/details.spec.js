const { checkIconLabels, checkKeyboardReturn, test, expect } = require('./test.js');

test('Dryer icon labels follow the configured tap', async ({ card }) => {
  await card.open('home');
  await checkIconLabels(card.tile());
});

test('Dryer keyboard returns from a nested page', async ({ card }) => {
  await card.open('home');
  await card.popUp();
  await checkKeyboardReturn(card.page, card.row('Device'), card.back);
});

test('Dryer rows open their own entities', async ({ card }) => {
  await card.open('home');
  await card.popUp();
  async function check(rows) {
    for (const [label, domain, name] of rows) {
      await card.enter(label);
      await expect(card.details).toHaveJSProperty('entityId', domain + '.example_dryer_' + name);
      await card.leave();
    }
  }
  await card.enter('Device');
  await expect(card.dialog.locator('.dryer-device').getByText('Power', { exact: true })).toHaveCount(0);
  await check([
    ['Connection', 'binary_sensor', 'connection'],
    ['IP address', 'sensor', 'host'],
    ['Wi-Fi signal', 'sensor', 'wifi_signal_strength'],
    ['Remote control', 'binary_sensor', 'remote_control_active'],
    ['Remote start allowed', 'binary_sensor', 'remote_start_allowed'],
    ['Door position', 'sensor', 'door_state'],
    ['Last load', 'sensor', 'last_load'],
    ['Total energy', 'sensor', 'energy_consumed'],
  ]);
  await card.leave();
  await card.dialog.getByText('Cycle settings', { exact: true }).click();
  await check([
    ['Program', 'select', 'program'],
    ['Finish in', 'number', 'finish_in'],
    ['Drying target', 'select', 'laundry_drying_target'],
    ['Gentle', 'switch', 'laundry_gentle'],
    ['Half load', 'switch', 'half_load'],
    ['Speed Perfect', 'switch', 'laundry_speed_perfect'],
    ['Power', 'switch', 'power_state'],
  ]);
  await card.enter('Settings');
  await check([
    ['Wrinkle guard', 'select', 'laundry_wrinkle_guard'],
    ['Child lock', 'switch', 'child_lock'],
    ['Iron dry', 'select', 'laundry_iron_dry_fine_adjust'],
    ['Cupboard dry', 'select', 'laundry_cupboard_dry_fine_adjust'],
    ['Cupboard dry plus', 'select', 'laundry_cupboard_dry_plus_fine_adjust'],
    ['End signal', 'select', 'laundry_end_signal_volume'],
    ['Key signal', 'select', 'laundry_key_signal_volume'],
    ['Brightness', 'number', 'laundry_brightness'],
  ]);
});

test('Dryer settings, availability and finish time follow their source entities', async ({ card }) => {
  await card.open('home');
  await card.popUp();
  const result = await card.dialog.evaluate((dialog) => {
    const { mapping, operation } = dialog._d;
    // Keep live updates from the test home from replacing these simulated states.
    for (const stop of dialog._stops) stop();
    const calls = [];
    const states = { ...dialog._hass.states };
    const set = (id, state) => { states[id] = { ...states[id], state }; };
    dialog._hass = { ...dialog._hass, states, callService: async (...args) => { calls.push(args); } };
    set(mapping.power, 'off');
    set(operation.entity_id, 'inactive');
    dialog.refresh();
    for (const key of ['half', 'speed']) {
      const row = [...dialog.shadowRoot.querySelectorAll('.dryer-main .row')]
        .find((item) => item.querySelector('.name').textContent === dialog._d.text[key]);
      const toggle = row.querySelector('ha-control-switch');
      toggle.checked = true;
      toggle.dispatchEvent(new Event('change'));
    }
    set(mapping.power, 'on');
    set(operation.entity_id, 'run');
    set(mapping.remaining, '0.5');
    const stamp = new Date(Date.now() - 600000);
    states[mapping.remaining].last_updated = stamp.toISOString();
    dialog._hass.locale = { ...dialog._hass.locale, time_format: '24', time_zone: 'server' };
    const expected = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', hour12: false,
      timeZone: dialog._hass.config.time_zone }).format(stamp.getTime() + 1800000);
    const end = dialog.readCurrent().endText;
    set(operation.entity_id, 'pause');
    const paused = dialog.readCurrent().endText;
    set(mapping.connection, 'off');
    const disconnected = dialog.readCurrent().status;
    set(mapping.connection, 'on');
    for (const key of ['child', 'wrinkle', 'iron', 'cupboard', 'cupboardPlus', 'brightness']) set(mapping[key], 'unavailable');
    dialog.refresh();
    return { calls, end, expected, paused, disconnected };
  });
  expect(result.calls).toEqual(['half_load', 'laundry_speed_perfect'].map((name) =>
    ['switch', 'turn_on', { entity_id: 'switch.example_dryer_' + name }]));
  expect(result.end).toContain(result.expected);
  expect(result.paused).toBe('');
  expect(result.disconnected).toBe('disconnected');
  await card.enter('Settings');
  const options = card.dialog.locator('.dryer-options');
  await expect(options.locator('.dryer-disabled')).toHaveCount(6);
  await expect(options.locator('ha-control-switch')).toHaveCount(1);
  await expect(options.locator('ha-control-switch').first()).toHaveJSProperty('disabled', true);
  await expect(options.locator('ha-control-select-menu')).toHaveCount(2);
  await expect(options).not.toContainText(/unavailable now/i);
});

test('Dryer remote permissions, optional IP, warnings and wrinkle controls', async ({ card }) => {
  await card.open('home');
  await card.popUp();
  await card.dialog.evaluate((dialog) => {
    for (const stop of dialog._stops) stop();
    const calls = [];
    dialog._hass = { ...dialog._hass, states: { ...dialog._hass.states }, entities: { ...dialog._hass.entities },
      callService: async (...args) => { calls.push(args); } };
    const { mapping } = dialog._d;
    dialog.simulate = (changes) => {
      for (const [key, state] of Object.entries(changes)) {
        const id = mapping[key];
        dialog._hass.states[id] = { ...dialog._hass.states[id], state };
      }
      dialog.refresh();
    };
    dialog.calls = calls;
    dialog.simulate({ remote: 'off', remoteStart: 'off', start: 'unavailable' });
  });
  const simulate = (changes) => card.dialog.evaluate((dialog, changes) => dialog.simulate(changes), changes);
  const main = card.dialog.locator('.dryer-main');
  await expect(main).toContainText('Turn on remote control');
  await simulate({ remote: 'on' });
  await expect(main).toContainText('Enable remote start');
  await expect(main.locator('.dryer-actions')).toBeHidden();
  await expect(main).toContainText('Est. duration 2 hr 15 min');
  await expect(main).toContainText('Est. end time');
  await card.dialog.evaluate(dialog => {
    const id = dialog._d.operation.entity_id;
    dialog._hass.states[id] = { ...dialog._hass.states[id], state: 'run' };
    dialog.refresh();
  });
  await expect(main.locator('.dryer-actions ha-control-button:visible')).toHaveCount(2);
  for (const label of ['Pause', 'Stop']) await expect(main.getByText(label, { exact: true })).toBeVisible();
  await expect(main).not.toContainText('Est. duration');
  await card.dialog.evaluate(dialog => {
    const id = dialog._d.operation.entity_id;
    dialog._hass.states[id] = { ...dialog._hass.states[id], state: 'ready' };
    dialog.refresh();
  });
  await simulate({ door: 'open' });
  await expect(main).not.toContainText('Enable remote start');
  await simulate({ door: 'closed', remoteStart: 'unknown', remote: 'unavailable' });
  await expect(main).toContainText('Start unavailable');
  await expect(main).toContainText('Check whether remote start');
  await simulate({ remoteStart: 'on' });
  await expect(main).not.toContainText('Check whether remote start');
  await simulate({ remote: 'on', remoteStart: 'on', start: 'unknown', tank: 'on' });
  await card.enter('Device');
  const device = card.dialog.locator('.dryer-device');
  await expect(device).toContainText('192.0.2.34');
  expect(await device.locator('.dryer-data').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length)).toBe(2);
  await expect(device.locator('.row:visible').first()).toContainText(/tank|container/i);
  // The energy graph loads independently of the IP row.
  const height = () => device.locator('.dryer-data').evaluate(node => node.offsetHeight);
  await simulate({ ip: 'unavailable' });
  await expect(device.getByText('IP address')).toBeHidden();
  const withoutIP = await height();
  await simulate({ ip: 'unknown' });
  expect(await height()).toBe(withoutIP);
  await card.dialog.evaluate(dialog => {
    const id = dialog._d.mapping.ip;
    dialog._hass.entities[id] = { ...dialog._hass.entities[id], disabled_by: 'user' };
    dialog.simulate({ ip: '192.0.2.99' });
  });
  expect(await height()).toBe(withoutIP);
  await card.dialog.evaluate(dialog => {
    delete dialog._hass.entities['sensor.example_dryer_host'];
    dialog.refresh();
  });
  expect(await height()).toBe(withoutIP);
  await card.leave();
  await card.enter('Settings');
  const calls = await card.dialog.evaluate(dialog => {
    const timer = () => dialog.shadowRoot.querySelector('.dryer-options ha-control-select-menu');
    const all = timer().options.map(o => o.value);
    dialog.params.config = { ...dialog.params.config, wrinkle_durations: ['min60', 'min120'] };
    dialog.refresh();
    const filtered = timer().options.map(o => o.value);
    for (const value of ['min90', 'min60', 'off']) {
      timer().dispatchEvent(new CustomEvent('wa-select', { detail: { item: { value } } }));
    }
    return { all, filtered, sent: dialog.calls };
  });
  expect(calls.all).toEqual(['off', 'min30', 'min60', 'min90', 'min120', 'min180']);
  expect(calls.filtered).toEqual(['off', 'min60', 'min120']);
  expect(calls.sent).toEqual(['min60', 'off'].map(option =>
    ['select', 'select_option', { entity_id: 'select.example_dryer_laundry_wrinkle_guard', option }]));
  await card.dialog.evaluate(dialog => {
    delete dialog._hass.entities[dialog._d.mapping.wrinkle];
    dialog.refresh();
  });
  await expect(card.dialog.locator('.dryer-options ha-control-switch')).toHaveCount(2);
});

test('Dryer finish in respects the range and refreshes estimates', async ({ card }) => {
  await card.page.setViewportSize({ width: 320, height: 720 });
  await card.open('home');
  await card.popUp();
  const panel = card.dialog.locator('.dryer-cycle');
  await expect(panel).toHaveJSProperty('expanded', false);
  await expect(panel.locator('ha-tile-info .state').first()).toHaveText('Gentle');
  await card.dialog.getByText('Cycle settings', { exact: true }).click();
  await expect(panel.locator('.dryer-finish')).toBeVisible();
  const result = await card.dialog.evaluate(dialog => {
    for (const stop of dialog._stops) stop();
    const calls = [];
    const states = { ...dialog._hass.states };
    dialog._hass = { ...dialog._hass, states, callService: async (...args) => { calls.push(args); } };
    const { finishIn, estimate } = dialog._d.mapping;
    const menus = () => dialog.shadowRoot.querySelectorAll('.dryer-finish ha-control-select-menu');
    const choose = (menu, value) => menu.dispatchEvent(new CustomEvent('wa-select', { detail: { item: { value } } }));
    const hours = menus()[0];
    const options = hours.options.map(o => o.value);
    choose(hours, '540');
    const firstMinute = menus()[1].options[0].value;
    const fits = menus()[1].getBoundingClientRect().right <= window.innerWidth;
    states[finishIn] = { ...states[finishIn], state: '32400' };
    states[estimate] = { ...states[estimate], state: '1.5' };
    dialog.refresh();
    const preview = dialog._d.preview;
    choose(menus()[1], '541');
    choose(menus()[0], '0');
    choose(hours, '1500');
    states[finishIn] = { ...states[finishIn], attributes: { ...states[finishIn].attributes, readonly: true } };
    choose(hours, '600');
    states[estimate] = { ...states[estimate], state: 'unavailable' };
    states[finishIn] = { ...states[finishIn], state: 'unavailable' };
    dialog.refresh();
    return { calls, preview, firstMinute, fits, empty: dialog._d.preview, options };
  });
  expect(result.fits).toBe(true);
  expect(result.firstMinute).toBe('540');
  expect(result.options).toHaveLength(25);
  expect(result.options).toContain('540');
  expect(result.calls).toEqual([32400, 32460, 0].map(value =>
    ['number', 'set_value', { entity_id: 'number.example_dryer_finish_in', value }]));
  expect(result.preview.estimate).toContain('1 hr 30 min');
  expect(result.empty).toEqual({ estimate: '', estimatedEnd: '' });
});

test('Dryer programs can be renamed, hidden and restored in the editor', async ({ card }) => {
  await card.edit('home');
  const panel = card.page.locator('dryer-tile-editor .programs');
  await card.section('Programs').getByText('Programs', { exact: true }).click();
  const input = panel.locator('ha-form input:not([type=checkbox])').first();
  const toggle = panel.locator('ha-switch').nth(1);
  const programs = () => panel.evaluate(node => node.getRootNode().host._config.programs);
  const star = panel.locator('ha-icon-button').nth(1);
  await star.click();
  await expect.poll(programs).toEqual({ 'Bed linens': { favorite: true } });
  await toggle.click();
  await expect(star).toHaveJSProperty('disabled', true);
  await toggle.click();
  await star.click();
  await expect.poll(programs).toBeUndefined();
  await input.fill('Cotton');
  await input.blur();
  await expect.poll(programs).toEqual({ Cottons: { name: 'Cotton' } });
  await toggle.click();
  await expect.poll(programs).toEqual({ Cottons: { name: 'Cotton' }, 'Bed linens': { enabled: false } });
  await toggle.click();
  await input.fill('');
  await input.blur();
  await expect.poll(programs).toBeUndefined();
});

test('Dryer program menu keeps the integration IDs and rejects hidden choices', async ({ card }) => {
  await card.open('home');
  await card.popUp();
  const result = await card.dialog.evaluate(dialog => {
    for (const stop of dialog._stops) stop();
    const calls = [];
    dialog._hass = { ...dialog._hass, callService: async (...args) => { calls.push(args); } };
    const programs = { Cottons: { name: 'Cotton' }, 'Bed linens': { enabled: false },
      laundrycare_dryer_program_cottoneco_cottoneco_cottoneco: { name: 'Eco cotton', favorite: true } };
    dialog.params.config = { ...dialog.params.config, programs };
    dialog.refresh();
    const menu = dialog.shadowRoot.querySelector('.dryer-main ha-control-select-menu');
    const labels = menu.options.map(o => o.label);
    const selected = dialog._d.programName;
    for (const value of ['Bed linens', 'laundrycare_dryer_program_cottoneco_cottoneco_cottoneco']) {
      menu.dispatchEvent(new CustomEvent('wa-select', { detail: { item: { value } } }));
    }
    return { selected, labels, calls };
  });
  const items = card.dialog.locator('.dryer-main ha-control-select-menu').first().locator('ha-dropdown-item');
  await expect(items.nth(1)).toHaveCSS('border-top-width', '1px');
  await expect(items.first().locator('ha-icon[slot=icon]')).toHaveJSProperty('icon', 'mdi:star');
  expect(result.selected).toBe('Cotton');
  expect(result.labels.slice(0, 2)).toEqual(['Eco cotton', 'Cotton']);
  expect(result.labels.filter(label => label === 'Eco cotton')).toHaveLength(1);
  expect(result.labels).not.toContain('Bed linens');
  expect(result.calls).toEqual([['select', 'select_option', { entity_id: 'select.example_dryer_program',
    option: 'laundrycare_dryer_program_cottoneco_cottoneco_cottoneco' }]]);
});

test('Dryer estimates stay together through a program change', async ({ card }) => {
  await card.open('home');
  await card.popUp();
  const estimates = card.dialog.locator('.dryer-estimate');
  const before = await estimates.innerText();
  expect(before).toContain('2 hr 15 min');
  const during = await card.dialog.evaluate(dialog => {
    for (const stop of dialog._stops) stop();
    const states = { ...dialog._hass.states };
    dialog._hass = { ...dialog._hass, states, callService: async () => {} };
    const { program, estimate, finishIn } = dialog._d.mapping;
    const menu = dialog.shadowRoot.querySelector('.dryer-main ha-control-select-menu');
    menu.dispatchEvent(new CustomEvent('wa-select', { detail: { item: { value: 'Bed linens' } } }));
    const visible = () => [...dialog.shadowRoot.querySelectorAll('.dryer-estimate strong')].map(node => node.textContent);
    const requested = visible();
    states[program] = { ...states[program], state: 'Bed linens' };
    states[estimate] = { ...states[estimate], state: 'unavailable' };
    states[finishIn] = { ...states[finishIn], state: 'unavailable' };
    dialog.refresh();
    return [requested, visible()];
  });
  for (const pair of during) {
    expect(pair[0]).toBe('2 hr 15 min');
    expect(pair[1]).toBeTruthy();
    expect(before).toContain(pair[1]);
  }
  await expect(estimates).toHaveText(/2 hr 15 min/);
  await card.dialog.evaluate(dialog => {
    const id = dialog._d.mapping.estimate;
    dialog._hass.states[id] = { ...dialog._hass.states[id], state: '1.5' };
    dialog.refresh();
  });
  await expect(estimates).toContainText('1 hr 30 min');
  await expect(estimates).toContainText('Est. end time');
});

require('./test.js').nativeBehavior(test, async (card, popup = true) => {
  await card.open('home');
  if (popup) await card.popUp();
  return [card.tile(), card.dialog];
});

test('Native behavior after renaming the dryer in the device registry', async ({ card }) => {
  await card.open('home');
  await card.popUp();
  await card.tile().evaluate((tile) => {
    const app = document.querySelector('home-assistant');
    const { entities, devices } = app.hass;
    const id = entities[tile._config.entity].device_id;
    app._updateHass({ devices: { ...devices, [id]: { ...devices[id], name_by_user: 'Laundry' } } });
  });
  await expect(card.tile().locator('.name').first()).toHaveText('Laundry');
  await expect(card.dialog.locator('ha-adaptive-dialog').first()).toHaveJSProperty('headerTitle', 'Laundry');
});
