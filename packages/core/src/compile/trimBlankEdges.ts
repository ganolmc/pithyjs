const ASCII_WHITESPACE = /^[ \t\n\f\r]*$/;

export function trimBlankEdges<T>(
  nodes: T[],
  textOf: (node: T) => string | null
): T[] {
  const blank = (node: T) => {
    const text = textOf(node);
    return text !== null && ASCII_WHITESPACE.test(text);
  };
  let start = 0;
  let end = nodes.length;
  while (start < end && blank(nodes[start])) start++;
  while (end > start && blank(nodes[end - 1])) end--;
  return nodes.slice(start, end);
}
