// split the Knowledge Base by heading; tables are never cut in half
export function chunk(doc, max = 1600) {
  const lines = doc.replace(/\r/g, "").split("\n")
    .filter((l) => !l.includes("data:image"))
    .map((l) => l.replace(/\\([.\-+!#&()\[\]*_])/g, "$1"));

  const path = [];
  const sections = [{ heading: "Overview", lines: [] }];
  for (const line of lines) {
    const md = line.match(/^(#{1,6})\s+(.*)/);
    const numbered = line.match(/^\**(\d\.(\d+)?)\s{1,}([A-Z][^|]{3,70}?)\**$/);
    if (md || numbered) {
      const level = md ? md[1].length : numbered[2] ? 2 : 1;
      const title = (md ? md[2] : `${numbered[1]} ${numbered[3]}`).replace(/\*/g, "").trim();
      if (!title) continue;
      path.length = level - 1;
      path[level - 1] = title;
      sections.push({ heading: path.filter(Boolean).join(" > "), lines: [] });
    } else {
      sections.at(-1).lines.push(line);
    }
  }

  const chunks = [];
  for (const s of sections) {
    // a block is a paragraph or a whole table
    const blocks = s.lines.join("\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    let text = "";
    for (const b of blocks) {
      if (text && text.length + b.length > max) {
        chunks.push({ heading: s.heading, content: text });
        text = "";
      }
      text += (text ? "\n\n" : "") + b;
    }
    if (text) chunks.push({ heading: s.heading, content: text });
  }
  return chunks;
}
