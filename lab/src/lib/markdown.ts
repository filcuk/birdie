// A small Markdown reader for lab/NOTES.md: headings, paragraphs, lists, code blocks, `code`
// and **bold**. It returns plain data, so nothing is ever inserted as HTML.

export type Inline = { kind: 'text' | 'code' | 'bold'; text: string };

export type Block =
  | { kind: 'heading'; level: number; inline: Inline[] }
  | { kind: 'paragraph'; inline: Inline[] }
  | { kind: 'list'; ordered: boolean; items: Inline[][] }
  | { kind: 'code'; text: string };

export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let at = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > at) out.push({ kind: 'text', text: text.slice(at, match.index) });
    out.push(match[1] !== undefined ? { kind: 'code', text: match[1] } : { kind: 'bold', text: match[2] });
    at = match.index + match[0].length;
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) });
  return out;
}

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let paragraph: string[] = [];
  const endParagraph = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', inline: inline(paragraph.join(' ')) });
    paragraph = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^\s*(?:([-*])|(\d+)\.)\s+(.*)$/.exec(line);
    if (line.startsWith('```')) {
      endParagraph();
      const code: string[] = [];
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i]);
      blocks.push({ kind: 'code', text: code.join('\n') });
    } else if (heading) {
      endParagraph();
      blocks.push({ kind: 'heading', level: heading[1].length, inline: inline(heading[2]) });
    } else if (item) {
      endParagraph();
      const ordered = item[2] !== undefined;
      const last = blocks.at(-1);
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(inline(item[3]));
      else blocks.push({ kind: 'list', ordered, items: [inline(item[3])] });
    } else if (!line.trim()) {
      endParagraph();
    } else if (/^\s+\S/.test(line) && blocks.at(-1)?.kind === 'list' && !paragraph.length) {
      // A wrapped list item.
      const list = blocks.at(-1) as Extract<Block, { kind: 'list' }>;
      list.items[list.items.length - 1].push(...inline(` ${line.trim()}`));
    } else {
      paragraph.push(line.trim());
    }
  }
  endParagraph();
  return blocks;
}
