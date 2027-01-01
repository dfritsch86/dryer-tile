// An isolated preview home with invented dryer entities.
const ha = require('./ha.js');
const { card, entity } = require('./fixtures.js');
const dashboard = { title: 'Dryer', views: [{ title: 'Home', path: 'home', type: 'sections',
  sections: [{ type: 'grid', cards: [card] }] }] };

const home = ha({
  card: 'dryer-tile',
  integration: 'homeconnect_ws',
  first: entity,
  dashboards: { 'demo-home': dashboard, 'test-rooms': { ...dashboard, views: [...dashboard.views,
    { title: 'Laundry', path: 'laundry', type: 'sections',
      sections: [{ type: 'grid', cards: [{ ...card, deep_link: 'laundry-details' }] }] },
    { title: 'Links', path: 'links', type: 'sections', sections: [{ type: 'grid', cards: [
      { type: 'button', name: 'Show dryer', tap_action: { action: 'navigate', navigation_path: '/test-rooms/laundry#laundry-details' } },
    ] }] },
  ] } },
});
module.exports = { ...home, loaded: ({ data }) => !!data?.operation };
