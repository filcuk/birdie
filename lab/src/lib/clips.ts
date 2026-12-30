/** Address of a recorded clip, from its path under `public/`, or under `input/` for a candidate (`candidates/…`, cut or `-clean`). */
export const clipUrl = (file: string) => {
  const m = /^(sounds|candidates)\/([a-z-]+)\/(\d+(?:-clean)?)\.ogg$/.exec(file);
  return m ? `/api/${m[1] === 'sounds' ? 'clip' : 'candidate'}/${m[2]}/${m[3]}.ogg` : null;
};
