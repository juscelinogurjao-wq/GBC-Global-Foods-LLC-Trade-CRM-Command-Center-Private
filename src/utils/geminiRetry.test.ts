import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatGeminiUserError,
  isTransientGeminiError,
  withGeminiRetryAndFallback,
} from './geminiRetry';

test('detects 503 UNAVAILABLE high demand error as transient', () => {
  const err = new Error(
    '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary.","status":"UNAVAILABLE"}}'
  );
  assert.equal(isTransientGeminiError(err), true);
  const formatted = formatGeminiUserError(err);
  assert.equal(formatted.httpStatus, 503);
  assert.ok(formatted.message.includes('503'));
});

test('retries and falls back to secondary model on transient 503 errors', async () => {
  const calls: string[] = [];
  const { result, modelUsed } = await withGeminiRetryAndFallback(
    async (model) => {
      calls.push(model);
      if (model === 'gemini-4-hydrogen') {
        throw new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}');
      }
      return { ok: true };
    },
    { attemptsPerModel: 2, baseDelayMs: 1, sleep: async () => {} }
  );

  assert.deepEqual(calls, [
    'gemini-4-hydrogen',
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
  ]);
  assert.equal(modelUsed, 'gemini-3.1-flash-lite');
  assert.deepEqual(result, { ok: true });
});

test('does not retry non-transient 403 permission errors', async () => {
  const calls: string[] = [];
  await assert.rejects(async () => {
    await withGeminiRetryAndFallback(
      async (model) => {
        calls.push(model);
        throw new Error('{"error":{"code":403,"status":"PERMISSION_DENIED"}}');
      },
      { attemptsPerModel: 2, baseDelayMs: 1, sleep: async () => {} }
    );
  });
  assert.deepEqual(calls, ['gemini-4-hydrogen']);
});

test('immediately falls back to next model when primary returns 404 NOT_FOUND', async () => {
  const calls: string[] = [];
  const { result, modelUsed } = await withGeminiRetryAndFallback(
    async (model) => {
      calls.push(model);
      if (model === 'gemini-3.5-transcribe') {
        throw new Error('{"error":{"code":404,"message":"models/gemini-3.5-transcribe is not found for API version v1","status":"NOT_FOUND"}}');
      }
      return { text: 'ok' };
    },
    {
      models: ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      attemptsPerModel: 2,
      baseDelayMs: 1,
      sleep: async () => {},
    }
  );
  assert.deepEqual(calls, ['gemini-3.5-transcribe', 'gemini-4-hydrogen']);
  assert.equal(modelUsed, 'gemini-4-hydrogen');
  assert.deepEqual(result, { text: 'ok' });
});
