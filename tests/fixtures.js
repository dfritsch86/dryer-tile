const entity = 'sensor.example_dryer_operation_state';
const card = { type: 'custom:dryer-tile', entity, last_load: 'sensor.example_dryer_last_load' };
const prepare = async (home) => {
  const values = [0, 0, 0.9, 0, 0, 1.3, 0.7, 0, 1.1, 0, 0.5, 0, 0, 0, 1];
  let total = 0;
  const stats = values.map((value, i) => {
    const start = new Date();
    start.setUTCHours(8, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - values.length + 1 + i);
    total += value;
    return { start: start.toISOString(), state: 130 + total, sum: total };
  });
  await home.commands(home.login().token, [{ type: 'recorder/import_statistics', metadata: {
    statistic_id: 'sensor.example_dryer_energy_consumed', source: 'recorder', name: null, unit_class: 'energy',
    unit_of_measurement: 'kWh', mean_type: 0, has_sum: true,
  }, stats }]);
};
module.exports = { entity, card, prepare };
