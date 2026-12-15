/**
 * The text of the block that opens at `header`, to its matching closing
 * brace: native source checks then hold through any reformat.
 */
export const blockOf = (source: string, header: string): string => {
  const start = source.indexOf(header);
  if (start < 0) throw new Error(`missing: ${header}`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`unclosed: ${header}`);
};
