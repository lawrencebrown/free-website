// A backup is one JSON file. Each picture has a line of its own, so a website with many pictures can be
// saved and read a line at a time. A browser can't hold a whole one as text once it passes 500 MB.
// Files from earlier versions are all on one line.

/** Starts a backup. Add each picture, then take the file. */
export function newBackup(content) {
  const parts = [JSON.stringify({ ...content, pictures: [] }).slice(0, -2)];
  return {
    add(picture) {
      // A Blob can be kept on disk, where text would fill the memory.
      parts.push(new Blob([`${parts.length > 1 ? ',' : ''}\n${JSON.stringify(picture)}`]));
    },
    file: () => new Blob([...parts, '\n]}'], { type: 'application/json' })
  };
}

async function* lines(file) {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let rest = '';
  for (;;) {
    const { value, done } = await reader.read();
    const pieces = decoder.decode(value, { stream: !done }).split('\n');
    pieces[0] = rest + pieces[0];
    rest = pieces.pop();
    yield* pieces;
    if (done) break;
  }
  yield rest;
}

/** Everything but the pictures, how many there are, and a way to go through them. Throws if the file isn't whole. */
export async function openBackup(file) {
  let head;
  let last;
  let count = -2; // the first and last lines aren't pictures
  for await (const line of lines(file)) {
    head ??= line;
    last = line;
    count++;
  }
  if (!head.endsWith('"pictures":[')) {
    const { pictures, ...content } = JSON.parse(await file.text());
    if (!Array.isArray(content.items) || !Array.isArray(pictures)) throw new Error('This isn’t a backup.');
    return { content, count: pictures.length, pictures: async function* () { yield* pictures; } };
  }
  if (last !== ']}') throw new Error('The end of the backup is missing.');
  const { pictures: none, ...content } = JSON.parse(`${head}]}`);
  return {
    content, count,
    async* pictures() {
      for await (const line of lines(file)) {
        if (line !== head && line !== ']}') yield JSON.parse(line.replace(/,$/, ''));
      }
    }
  };
}
