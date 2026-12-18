import vm from 'node:vm';

export const type = 'code.js';

// ملاحظة: vm مش sandbox آمن 100%، ومناسب لكودك إنت بس (مش كود غريب).
// الكود بتكتبه كأنه جسم دالة: بتستقبل data وبترجّع النتيجة بـ return
export async function execute({ code, data, timeoutMs = 5000 }) {
  if (typeof code !== 'string') throw new Error('code.js: "code" is required');
  const logs = [];
  const sandbox = vm.createContext({
    console: { log: (...a) => logs.push(a.map(String).join(' ')) },
    JSON, Math, Date, Array, Object, String, Number, Boolean, RegExp, Map, Set,
    __data: data,
  });
  // الدالة بتتنفذ جوه vm نفسه، فالـ timeout يوقف أي حلقة لا نهائية
  const promise = vm.runInContext(
    `(async (data) => {\n${code}\n})(__data)`,
    sandbox,
    { timeout: timeoutMs }
  );
  let timer;
  const timeout = new Promise((_, rej) => {
    timer = setTimeout(() => rej(new Error('code.js: timeout')), timeoutMs);
  });
  try {
    const result = await Promise.race([promise, timeout]);
    // نحوّل النتيجة لـ JSON عادي (يشيل أي دوال ويطلّعها من عالم الـ vm)
    return { result: result === undefined ? null : JSON.parse(JSON.stringify(result)), logs };
  } finally {
    clearTimeout(timer);
  }
}
