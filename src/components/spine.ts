// Centres a name across a cassette's spine (ModePicker) by its drawn letters, as fonts leave
// uneven room above and below them.
import type { Attachment } from 'svelte/attachments';

const pen = document.createElement('canvas').getContext('2d');

/** On the strip of label; its only child holds the name. */
export const centreOnSpine: Attachment<HTMLElement> = (strip) => {
  const text = strip.firstElementChild as HTMLElement;

  function centre() {
    if (!pen) return;
    const { fontFamily, fontWeight, textTransform } = getComputedStyle(strip);
    // Measured large, for a size of 1.
    pen.font = `${fontWeight} 100px ${fontFamily}`;
    const written = text.textContent ?? '';
    const name = pen.measureText(textTransform === 'uppercase' ? written.toUpperCase() : written);
    const letters = name.actualBoundingBoxAscent - name.actualBoundingBoxDescent;
    const line = name.fontBoundingBoxAscent - name.fontBoundingBoxDescent;
    // The tops of the letters point right.
    text.style.translate = `${((line - letters) / 200).toFixed(3)}em 0`;
  }

  centre();
  // Again when the name is changed, and once its font has arrived.
  const observer = new MutationObserver(centre);
  observer.observe(text, { characterData: true, childList: true, subtree: true });
  document.fonts.addEventListener('loadingdone', centre);
  return () => {
    observer.disconnect();
    document.fonts.removeEventListener('loadingdone', centre);
  };
};
