// An isolated preview home with invented dryer entities.
const ha = require('./ha.js');
const { card, entity } = require('./fixtures.js');
const dashboard = { title: 'Dryer', views: [{ title: 'Home', path: 'home', type: 'sections',
  sections: [{ type: 'grid', cards: [card] }] }] };

const home = ha({
  card: 'dryer-tile',
  integration: 'homeconnect_ws',
  first: entity,
  dashboards: { 'demo-home': dashboard, 'test-rooms': dashboard },
});
module.exports = { ...home, loaded: ({ data }) => !!data?.operation };
