import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeGeneration } from '../safeGeneration.ts';

test('all existing text, search, reference-image and edit request shapes are preserved', () => {
  for (const request of [
    { model: 'gemini-3.5-flash-lite', contents: 'original prompt', config: { systemInstruction: 'unchanged', temperature: 0.7, tools: [{ googleSearch: {} }] } },
    { model: 'gemini-3.5-flash-lite', contents: [{ role: 'user', parts: [{ text: 'original' }] }] },
    { model: 'gemini-nano-banana-3', contents: { parts: [{ inlineData: { data: 'AA==', mimeType: 'image/png' } }, { text: 'edit instructions' }] }, config: { imageConfig: { aspectRatio: '9:16', imageSize: '4K' }, tools: [{ googleSearch: { searchTypes: { webSearch: {}, imageSearch: {} } } }] } },
  ]) assert.deepEqual(safeGeneration(request), request);
});

test('Hydrogen uses server-controlled LOW thinking for both new and already-open tabs', () => {
  for (const model of ['gemini-4-hydrogen', 'gemini-3.6-flash']) {
    const request = { model, contents: 'prompt', config: { systemInstruction: 'unchanged', temperature: 0.7, tools: [{ googleSearch: {} }] } };
    const expected = { model: 'gemini-4-hydrogen', contents: 'prompt', config: { thinkingConfig: { thinkingLevel: 'LOW' } } };
    assert.deepEqual(safeGeneration({ model, contents: 'prompt' }), expected);
    assert.deepEqual(safeGeneration(request), {
      ...expected, config: { ...expected.config, systemInstruction: 'unchanged', tools: request.config.tools },
    });
    assert.equal(request.config.temperature, 0.7);
    assert.throws(() => safeGeneration({ ...request, config: { thinkingConfig: { thinkingLevel: 'HIGH' } } }), /INVALID_GENERATION_CONFIG/);
  }
});

test('rejects key-exfiltration transport overrides before SDK execution', () => {
  for (const extra of [
    { config: { httpOptions: { baseUrl: 'https://attacker.invalid', headers: { 'x-goog-api-key': 'replace' } } } },
    { httpOptions: { baseUrl: 'https://attacker.invalid' } },
    { config: { apiKey: 'replace' } }, { config: { tools: [{ urlContext: {} }] } },
    { model: 'https://attacker.invalid/model' }, { model: '../operations/anything' }, { config: [] },
  ]) assert.throws(() => safeGeneration({ model: 'gemini-4-hydrogen', contents: 'test', ...extra }), /INVALID_GENERATION/);
});

test('legacy image requests migrate without mutating inputs or accepting transport overrides', () => {
  const previous = { model: 'gemini-nano-banana-2.1', contents: 'generate', config: { imageConfig: { imageSize: '2K' } } };
  assert.deepEqual(safeGeneration(previous), { ...previous, model: 'gemini-nano-banana-3' });
  for (const size of ['512', '512px', '1K', '2K', '4K']) {
    const request = { model: 'gemini-3.1-flash-image', contents: { parts: [{ text: 'edit' }, { inlineData: { mimeType: 'image/png', data: 'AA==' } }] }, config: { imageConfig: { aspectRatio: '9:16', imageSize: size }, tools: [{ googleSearch: { searchTypes: { webSearch: {}, imageSearch: {} } } }] } };
    const result = safeGeneration(request);
    assert.equal(result.model, 'gemini-nano-banana-3');
    assert.equal(result.config.imageConfig.imageSize, size.startsWith('512') ? '1K' : size);
    assert.deepEqual(result.contents, request.contents);
    assert.deepEqual(result.config.tools, request.config.tools);
    assert.equal(request.config.imageConfig.imageSize, size);
    assert.throws(() => safeGeneration({ ...request, config: { ...request.config, httpOptions: { baseUrl: 'https://attacker.invalid' } } }), /INVALID_GENERATION/);
  }
  assert.throws(() => safeGeneration({ model: 'gemini-3.1-flash-image-preview', contents: 'test' }), /INVALID_GENERATION/);
});

test('only inline text and image inputs are accepted from the browser', () => {
  const base = { model: 'gemini-4-hydrogen', contents: 'example' };
  for (const part of [{ fileData: { fileUri: 'files/example' } }, { functionResponse: {} }, { inlineData: { data: 'AA==', mimeType: 'text/plain' } }]) {
    assert.throws(() => safeGeneration({ ...base, contents: { parts: [part] } }), /INVALID_GENERATION/);
    assert.throws(() => safeGeneration({ ...base, config: { systemInstruction: { parts: [part] } } }), /INVALID_GENERATION/);
  }
});
