import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChromeExtensionFiles, normalizeExtensionBaseUrl } from './chromeExtensionFiles';

test('normalizeExtensionBaseUrl validates https and localhost origins', () => {
  assert.equal(
    normalizeExtensionBaseUrl('https://ais-pre-example.run.app/foo'),
    'https://ais-pre-example.run.app'
  );
  assert.equal(normalizeExtensionBaseUrl('http://localhost:3000/bar'), 'http://localhost:3000');
  assert.equal(normalizeExtensionBaseUrl('javascript:alert(1)'), 'http://localhost:3000');
});

test('buildChromeExtensionFiles produces valid MV3 manifest with WhatsApp, LinkedIn, and CRM iframe bridge', () => {
  const entries = buildChromeExtensionFiles('https://ais-pre-example.run.app');
  const manifestEntry = entries.find((e) => e.name.endsWith('/manifest.json'));
  const configEntry = entries.find((e) => e.name.endsWith('/config.json'));
  const contentEntry = entries.find((e) => e.name.endsWith('/content.js'));
  const bridgeEntry = entries.find((e) => e.name.endsWith('/crm_bridge.js'));
  const backgroundEntry = entries.find((e) => e.name.endsWith('/background.js'));
  const popupEntry = entries.find((e) => e.name.endsWith('/popup.js'));

  assert.ok(manifestEntry);
  assert.ok(configEntry);
  assert.ok(contentEntry);
  assert.ok(bridgeEntry);
  assert.ok(backgroundEntry);
  assert.ok(popupEntry);

  const manifest = JSON.parse(String(manifestEntry.content));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.host_permissions.includes('https://web.whatsapp.com/*'));
  assert.ok(manifest.host_permissions.includes('https://www.linkedin.com/*'));
  assert.ok(manifest.host_permissions.includes('https://aistudio.google.com/*'));
  assert.ok(manifest.host_permissions.includes('https://ais-pre-example.run.app/*'));
  assert.deepEqual(manifest.content_scripts[0].matches, [
    'https://web.whatsapp.com/*',
    'https://www.linkedin.com/*',
  ]);
  assert.equal(manifest.content_scripts[1].all_frames, true);
  assert.deepEqual(manifest.content_scripts[1].js, ['crm_bridge.js']);

  const config = JSON.parse(String(configEntry.content));
  assert.equal(config.defaultBackendUrl, 'https://ais-pre-example.run.app');

  const contentCode = String(contentEntry.content);
  assert.ok(contentCode.includes('linkedin.com'));
  assert.ok(contentCode.includes('msg-s-event-listitem'));
  assert.ok(contentCode.includes('msg-overlay-conversation-bubble'));
  assert.equal(/\.innerHTML\s*=|insertAdjacentHTML|document\.write/i.test(contentCode), false);

  const backgroundCode = String(backgroundEntry.content);
  assert.ok(backgroundCode.includes('tryExtractViaOpenCrmTab'));
  assert.ok(backgroundCode.includes("credentials: 'include'"));

  const bridgeCode = String(bridgeEntry.content);
  assert.ok(bridgeCode.includes('GBC_BRIDGE_EXTRACT'));
  assert.ok(bridgeCode.includes('gbc-extension-captured'));

  const popupCode = String(popupEntry.content);
  assert.ok(popupCode.includes('https://www.linkedin.com'));
});
