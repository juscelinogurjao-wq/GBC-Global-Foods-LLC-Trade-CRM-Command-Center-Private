import test from 'node:test';
import assert from 'node:assert/strict';
import { ExtensionInboxStore, isAllowedBridgeOrigin } from './extensionBridge';

test('isAllowedBridgeOrigin permits Chrome extensions and same-host origins while blocking untrusted sites', () => {
  assert.equal(
    isAllowedBridgeOrigin('chrome-extension://abcdefghijklmnopabcdefghijklmnop', 'example.run.app'),
    true
  );
  assert.equal(
    isAllowedBridgeOrigin('https://example.run.app', 'example.run.app'),
    true
  );
  assert.equal(isAllowedBridgeOrigin('http://localhost:3000', 'localhost:3000'), true);
  assert.equal(isAllowedBridgeOrigin('https://evil.example.com', 'example.run.app'), false);
  assert.equal(isAllowedBridgeOrigin('chrome-extension://not-a-valid-id', 'example.run.app'), false);
});

test('ExtensionInboxStore adds, lists, and acknowledges items with cap', () => {
  const store = new ExtensionInboxStore(2);
  const first = store.add({
    sourceTitle: 'Mansur',
    modelUsed: 'gemini-4-hydrogen',
    transcripts: [],
    extracted: { name: 'Mansur' },
  });
  const second = store.add({
    sourceTitle: 'Alexi',
    modelUsed: 'gemini-4-hydrogen',
    transcripts: [],
    extracted: { name: 'Alexi' },
  });
  const third = store.add({
    sourceTitle: 'Shameem',
    modelUsed: 'gemini-4-hydrogen',
    transcripts: [],
    extracted: { name: 'Shameem' },
  });

  const all = store.list();
  assert.equal(all.length, 2);
  assert.equal(all[0].id, third.id);
  assert.equal(all[1].id, second.id);
  assert.equal(all.some((i) => i.id === first.id), false);

  const removed = store.acknowledge([second.id]);
  assert.equal(removed, 1);
  assert.equal(store.list().length, 1);
});
