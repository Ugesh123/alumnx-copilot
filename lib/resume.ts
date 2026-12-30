export type Job = { title: string; company: string; details: string; link: string };

// contact details are not needed for matching, so they never leave the server
export function redact(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/(\+?\d[\d\s()-]{8,}\d)/g, (m) => (m.replace(/\D/g, "").length >= 10 ? "[phone]" : m))
    .replace(/https?:\/\/\S+|(www\.)?linkedin\.com\/\S+/gi, "[link]");
}

// the Jobs tools reply with plain text; turn it into a list
export function parseJobs(text: string): Job[] {
  return text.split(/\n(?=\s*\d+\.\s+\*\*)/).flatMap((block) => {
    const head = block.match(/\*\*(.+?)\*\*\s+at\s+(.+)/);
    const link = block.match(/Apply:\s*(https:\/\/\S+)/);
    if (!head || !link) return [];
    const details = block.match(/Experience:.*/)?.[0] ?? "";
    return [{ title: head[1].trim(), company: head[2].trim(), details: details.trim(), link: link[1] }];
  });
}
