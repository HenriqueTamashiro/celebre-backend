import { API_KEY_PATTERN, cleanApiKey, normalizeAzureEndpoint } from './ai-providers';

describe('cleanApiKey', () => {
  const AZURE = 'A'.repeat(84);

  it.each([
    [`api-key${AZURE}`, AZURE], // o caso real: rótulo colado sem separador
    [`api-key: ${AZURE}`, AZURE],
    [`api-key=${AZURE}`, AZURE],
    [`x-api-key: ${AZURE}`, AZURE],
    [
      'Authorization: Bearer sk-proj-1234567890abcdefghij',
      'sk-proj-1234567890abcdefghij',
    ],
    ['Bearer sk-proj-1234567890abcdefghij', 'sk-proj-1234567890abcdefghij'],
    ['OPENAI_API_KEY=sk-proj-1234567890abcdefghij', 'sk-proj-1234567890abcdefghij'],
    ['AZURE_OPENAI_API_KEY="abc1234567890abcdefghij"', 'abc1234567890abcdefghij'],
    ['  "sk-ant-api03-1234567890abcdef"  ', 'sk-ant-api03-1234567890abcdef'],
  ])('%s → só a chave', (raw, expected) => {
    expect(cleanApiKey(raw)).toBe(expected);
    expect(API_KEY_PATTERN.test(cleanApiKey(raw))).toBe(true);
  });

  it.each([
    'sk-ant-api03-1234567890abcdef',
    'sk-proj-1234567890abcdefghij',
    'AIzaSyD-1234567890abcdefghij',
    'sk-or-v1-1234567890abcdefghij',
  ])('chave limpa não muda: %s', (key) => {
    expect(cleanApiKey(key)).toBe(key);
  });
});

describe('normalizeAzureEndpoint', () => {
  it('guarda só a origem, em minúsculas', () => {
    expect(
      normalizeAzureEndpoint(
        'https://Solo-OpenAI.openai.azure.com/openai/deployments/x?a=1',
      ),
    ).toBe('https://solo-openai.openai.azure.com');
  });

  it.each([
    'http://x.openai.azure.com',
    'https://user:pw@x.openai.azure.com',
    'https://evil.com',
  ])('recusa %s', (value) => {
    expect(normalizeAzureEndpoint(value)).toBeNull();
  });
});
