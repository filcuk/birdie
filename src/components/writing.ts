// Writing on the back of a cassette (CassetteBack) ends where the label does.

/**
 * What is left of `value` once it fits: letters are taken off just before the caret, where they
 * were typed or pasted. A text that was already too long (`before`) can still be shortened.
 */
export function trimToFit(value: string, caret: number, before: string, fits: (text: string) => boolean): { value: string; caret: number } {
  const least = fits(before) ? 0 : before.length;
  const head = [...value.slice(0, caret)];
  const tail = value.slice(caret);
  let text = value;
  while (head.length && text.length > least && !fits(text)) {
    head.pop();
    text = head.join('') + tail;
  }
  return { value: text, caret: text.length - tail.length };
}

/** Takes what was just written in a field back to what fits in it, and returns that. */
export function keepWithin(field: HTMLInputElement | HTMLTextAreaElement, before: string): string {
  // Tall letters reach a little out of their line; only another whole line is too much.
  const slack = parseFloat(getComputedStyle(field).lineHeight) / 2 || 0;
  const fits = (text: string) => {
    if (field.value !== text) field.value = text;
    return field.scrollWidth <= field.clientWidth && field.scrollHeight <= field.clientHeight + slack;
  };
  const written = field.value;
  if (fits(written)) return written;
  const { value, caret } = trimToFit(written, field.selectionStart ?? written.length, before, fits);
  field.value = value;
  field.setSelectionRange(caret, caret);
  field.scrollTo(0, 0);
  return value;
}
