// Shared behaviour for dialogs.

/**
 * Closes a modal dialog when its background is pressed. Attach it with
 * `{@attach closeOnBackground}`. The press must start and end outside the box: the
 * dialog's own padding also reports the dialog as the target, and a drag that starts
 * inside (selecting text, for example) should not close it.
 */
export function closeOnBackground(dialog: HTMLDialogElement) {
  let pressed = false;
  const outside = (e: MouseEvent) => {
    if (e.target !== dialog) return false;
    const box = dialog.getBoundingClientRect();
    return e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
  };
  const down = (e: PointerEvent) => (pressed = outside(e));
  const click = (e: MouseEvent) => {
    if (pressed && outside(e)) dialog.close();
    pressed = false;
  };
  dialog.addEventListener('pointerdown', down);
  dialog.addEventListener('click', click);
  return () => {
    dialog.removeEventListener('pointerdown', down);
    dialog.removeEventListener('click', click);
  };
}
