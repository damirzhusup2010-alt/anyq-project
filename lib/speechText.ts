export const speechLimit = 1200;

export function firstChunk(text: string, limit = speechLimit) {
  if (text.length <= limit) return text;
  const prefix = text.slice(0, limit);
  const end = [...prefix.matchAll(/[.!?…](?=\s)/g)].pop();
  if (end) return prefix.slice(0, end.index! + 1);
  const space = prefix.lastIndexOf(" ");
  return space > 0 ? prefix.slice(0, space) : prefix.replace(/[\uD800-\uDBFF]$/, "");
}

export function speechChunks(lines: string[], limit = speechLimit) {
  const result: string[] = [];
  for (const line of lines) {
    let rest = line.trim();
    while (rest) {
      const part = firstChunk(rest, limit);
      result.push(part);
      rest = rest.slice(part.length).trimStart();
    }
  }
  return result;
}
