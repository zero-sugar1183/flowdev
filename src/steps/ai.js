// أدوات الـ AI: كل واحدة خطوة مستقلة. المفاتيح بتتقرا من env ومش بتتسجل في اللوج.

function needKey(env, name) {
  const v = env[name];
  if (!v) throw new Error(`Missing API key: set ${name} in your .env file`);
  return v;
}

async function postJson(url, headers, body, timeoutMs = 120000) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`AI request failed (${res.status}): ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

export const gemini = {
  type: 'ai.gemini',
  async execute({ prompt, system, model }, { env }) {
    if (!prompt) throw new Error('ai.gemini: "prompt" is required');
    const key = needKey(env, 'GEMINI_API_KEY');
    const m = model ?? env.GEMINI_MODEL ?? 'gemini-flash-latest';
    const data = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,
      { 'x-goog-api-key': key },
      {
        contents: [{ parts: [{ text: prompt }] }],
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      }
    );
    const output = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
    return {
      output,
      usage: { input: data.usageMetadata?.promptTokenCount, output: data.usageMetadata?.candidatesTokenCount },
    };
  },
};

export const claude = {
  type: 'ai.claude',
  async execute({ prompt, system, model, maxTokens = 4000 }, { env }) {
    if (!prompt) throw new Error('ai.claude: "prompt" is required');
    const key = needKey(env, 'ANTHROPIC_API_KEY');
    const data = await postJson(
      'https://api.anthropic.com/v1/messages',
      { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      {
        model: model ?? env.CLAUDE_MODEL ?? 'claude-sonnet-5-5',
        max_tokens: maxTokens,
        ...(system ? { system } : {}),
        messages: [{ role: 'user', content: prompt }],
      }
    );
    const output = (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { output, usage: { input: data.usage?.input_tokens, output: data.usage?.output_tokens } };
  },
};

// يشتغل مع OpenAI ومع أي خدمة بنفس الشكل (DeepSeek, OpenRouter, Ollama...)
export const openai = {
  type: 'ai.openai',
  async execute({ prompt, system, model, baseUrl = 'https://api.openai.com/v1', apiKeyEnv = 'OPENAI_API_KEY' }, { env }) {
    if (!prompt) throw new Error('ai.openai: "prompt" is required');
    if (!model) throw new Error('ai.openai: "model" is required (اكتب اسم الموديل)');
    const headers = {};
    if (env[apiKeyEnv]) headers.authorization = `Bearer ${env[apiKeyEnv]}`;
    else if (baseUrl.includes('api.openai.com')) needKey(env, apiKeyEnv);
    const data = await postJson(`${baseUrl.replace(/\/$/, '')}/chat/completions`, headers, {
      model,
      messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }],
    });
    return {
      output: data.choices?.[0]?.message?.content ?? '',
      usage: { input: data.usage?.prompt_tokens, output: data.usage?.completion_tokens },
    };
  },
};
