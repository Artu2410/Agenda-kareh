// Todo lo que se escribe en el sistema queda en MAYÚSCULAS.
// Excepciones: la evolución del profesional (editor de texto enriquecido, contenteditable),
// emails, contraseñas, códigos, fechas/números y cualquier campo con data-keep-case.
const TEXT_TYPES = new Set(['text', 'search', '']);

const shouldUppercase = (element) => {
  if (!element || element.dataset?.keepCase !== undefined) return false;
  if (element.closest?.('[data-keep-case]')) return false;
  if (element.tagName === 'TEXTAREA') return true;
  if (element.tagName !== 'INPUT') return false;
  const type = (element.getAttribute('type') || '').toLowerCase();
  if (!TEXT_TYPES.has(type)) return false;
  const hint = `${element.name || ''} ${element.id || ''} ${element.autocomplete || ''} ${element.inputMode || ''}`.toLowerCase();
  return !/(mail|password|otp|code|codigo|url|web|token)/.test(hint);
};

const handleInput = (event) => {
  const element = event.target;
  if (event.isComposing || !shouldUppercase(element)) return;
  const { value } = element;
  const upper = value.toLocaleUpperCase('es-AR');
  if (upper === value) return;
  const { selectionStart, selectionEnd } = element;
  // Se cambia el valor antes de que React lo lea en su onChange. Se usa el setter nativo
  // para que React detecte el cambio (su seguimiento interno intercepta element.value = ...).
  const proto = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, upper);
  try { element.setSelectionRange(selectionStart, selectionEnd); } catch { /* algunos tipos no lo permiten */ }
};

export const installUppercaseInputs = () => {
  window.addEventListener('input', handleInput, true);
  return () => window.removeEventListener('input', handleInput, true);
};
