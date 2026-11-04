import test from 'node:test';
import assert from 'node:assert/strict';
import { RemoteBrowser } from '../browser.mjs';

function fixture(matches = 1) {
  let filled = null, selected = null;
  const page = {
    url: () => 'https://www.youtube.com/',
    title: async () => 'YouTube',
    bringToFront: async () => {},
    getByRole(role, options) {
      selected = { role, options };
      return {
        waitFor: async () => {},
        count: async () => matches,
        fill: async value => { filled = value; },
        boundingBox: async () => null,
      };
    },
    locator: () => ({ ariaSnapshot: async () => '- searchbox' }),
  };
  const browser = new RemoteBrowser({ root: '.', mode: 'personal' });
  browser.pageFor = async () => ({ id: 'yt', page });
  browser.observe = async () => ({ tabId: 'yt', observationId: 'fresh' });
  const observe = () => {
    const id = String(Math.random());
    browser.observations.set(id, {
      tabId: 'yt', url: 'https://www.youtube.com/',
      createdAt: Date.now(), navigationVersion: 0,
    });
    browser.navigationVersions.set(page, 0);
    return id;
  };
  return { browser, observe, selected: () => selected, filled: () => filled };
}

test('unique unnamed YouTube searchbox can be filled by exact role', async () => {
  const f = fixture();
  const out = await f.browser.act({
    observationId: f.observe(), action: 'fill', role: 'searchbox',
    value: 'Nha toi co treo mot la co',
  });
  assert.deepEqual(f.selected(), { role: 'searchbox', options: undefined });
  assert.equal(f.filled(), 'Nha toi co treo mot la co');
  assert.equal(out.actionCompleted, true);
});

test('unnamed role-only selectors fail closed when multiple elements match', async () => {
  const f = fixture(2);
  await assert.rejects(
    f.browser.act({ observationId: f.observe(), action: 'fill', role: 'textbox', value: 'test' }),
    /ambiguous: 2 matches/,
  );
  assert.equal(f.filled(), null);
});

test('named selectors stay exact, and missing roles are rejected', async () => {
  const f = fixture();
  await f.browser.act({
    observationId: f.observe(), action: 'fill', role: 'searchbox', name: 'Search',
    value: 'test',
  });
  assert.deepEqual(f.selected(), { role: 'searchbox', options: { name: 'Search', exact: true } });
  await assert.rejects(
    f.browser.act({ observationId: f.observe(), action: 'fill', value: 'test' }),
    /role is required/,
  );
});
