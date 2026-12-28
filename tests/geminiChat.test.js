const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const envKeys = [
  'GEMINI_API_KEY',
  'GEMINI_API_KEY_2',
  'OPENAI_API_KEY',
  'GEMINI_MODEL_1',
  'GEMINI_MODEL',
  'GEMINI_MODEL_2',
  'OPENAI_MODEL',
];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

process.env.GEMINI_API_KEY = 'test-gemini-key-1';
process.env.GEMINI_API_KEY_2 = 'test-gemini-key-2';
process.env.OPENAI_API_KEY = '';
process.env.GEMINI_MODEL_1 = 'configured-primary-model';
process.env.GEMINI_MODEL_2 = 'configured-secondary-model';

const { generateChatReply } = require('../config/gemini');
const originalFetch = global.fetch;

before(() => {
  process.env.GEMINI_API_KEY = 'test-gemini-key-1';
  process.env.GEMINI_API_KEY_2 = 'test-gemini-key-2';
  process.env.OPENAI_API_KEY = '';
  process.env.GEMINI_MODEL_1 = 'configured-primary-model';
  process.env.GEMINI_MODEL_2 = 'configured-secondary-model';
});

after(() => {
  global.fetch = originalFetch;
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = originalEnv[key];
    }
  }
});

test('chat prioritizes configured model and fails over to the next provider on timeout', async () => {
  const requestedUrls = [];
  global.fetch = async (url) => {
    requestedUrls.push(String(url));
    if (requestedUrls.length <= 2) {
      const error = new Error('simulated timeout');
      error.name = 'TimeoutError';
      throw error;
    }

    return {
      ok: true,
      text: async () => JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"reply":"Berhasil","quick_replies": []}' }] } }],
      }),
    };
  };

  const result = await generateChatReply({
    systemInstruction: 'test',
    messages: [{ role: 'user', content: 'test' }],
    expectJson: true,
  });

  assert.equal(result.providerUsed, 'GEMINI_2');
  assert.equal(result.modelUsed, 'configured-secondary-model');
  assert.match(requestedUrls[0], /configured-primary-model:generateContent$/);
  assert.match(requestedUrls[1], /gemini-3\.1-flash-lite:generateContent$/);
  assert.match(requestedUrls[2], /configured-secondary-model:generateContent$/);
});

test('chat tries a fallback Gemini model when the configured model returns HTTP 503', async () => {
  const requestedUrls = [];
  global.fetch = async (url) => {
    requestedUrls.push(String(url));
    if (requestedUrls.length === 1) {
      return {
        ok: false,
        status: 503,
        text: async () => '{"error":{"message":"temporarily unavailable"}}',
      };
    }

    return {
      ok: true,
      text: async () => JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
      }),
    };
  };

  const result = await generateChatReply({
    systemInstruction: 'test',
    messages: [{ role: 'user', content: 'test' }],
    expectJson: true,
  });

  assert.equal(result.providerUsed, 'GEMINI_1');
  assert.equal(result.modelUsed, 'gemini-3.1-flash-lite');
  assert.match(requestedUrls[0], /configured-primary-model:generateContent$/);
  assert.match(requestedUrls[1], /gemini-3\.1-flash-lite:generateContent$/);
});
