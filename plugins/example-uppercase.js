// مثال على أداة جديدة: ملف واحد في مجلد plugins وهي تظهر لوحدها
export const type = 'text.uppercase';
export async function execute({ text = '' }) {
  return { output: String(text).toUpperCase() };
}
