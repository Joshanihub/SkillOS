import assert from 'node:assert/strict';
import test from 'node:test';
import { CreativeAdapter, CreativeProviderUnavailableError } from './creative-adapter';

test('creative adapter fails explicitly without creating a synthetic completed result', async () => {
  const adapter = new CreativeAdapter();

  await assert.rejects(
    adapter.executeCreativeTask({
      capability: 'creative.generate',
      prompt: 'Create a test image',
      assetType: 'image',
      modelProvider: 'openai',
      modelId: 'image-generation',
    }),
    (error: unknown) => error instanceof CreativeProviderUnavailableError
      && error.code === 'CREATIVE_PROVIDER_UNAVAILABLE',
  );
});
