// يحل الأقواس {{...}} باستخدام نتائج الخطوات السابقة
// مثال: "{{review.output}}" يتحول لناتج خطوة اسمها review
const WHOLE = /^\{\{\s*([\w.$-]+)\s*\}\}$/;
const ANY = /\{\{\s*([\w.$-]+)\s*\}\}/g;

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function resolve(value, context) {
  if (typeof value === 'string') {
    const whole = value.match(WHOLE);
    if (whole) return getPath(context, whole[1]); // يحافظ على النوع (كائن/رقم)
    return value.replace(ANY, (_, p) => {
      const v = getPath(context, p);
      if (v === undefined || v === null) return '';
      return typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v);
    });
  }
  if (Array.isArray(value)) return value.map((v) => resolve(v, context));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, resolve(v, context)])
    );
  }
  return value;
}
