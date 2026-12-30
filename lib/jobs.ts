import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { parseJobs, type Job } from "@/lib/resume";

// only these two search tools are ever called (never post_job)
export async function findJobs(resumeText: string, keywords: string[]): Promise<Job[]> {
  const client = new Client({ name: "alumnx-copilot", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(process.env.ALUMNX_MCP_URL!)));
  try {
    const calls = [
      { name: "search_jobs_by_resume", arguments: { resumeText, topN: 8 } },
      ...keywords.slice(0, 2).map((keyword) => ({ name: "search_jobs_by_keyword", arguments: { keyword, topN: 5 } })),
    ];
    const results = await Promise.allSettled(calls.map((c) => client.callTool(c)));
    if (results.every((r) => r.status === "rejected")) throw new Error("Job search failed");

    const jobs = results.flatMap((r) => {
      if (r.status !== "fulfilled") return [];
      const content = r.value.content as { type: string; text?: string }[];
      return parseJobs(content.map((c) => c.text ?? "").join("\n"));
    });
    return [...new Map(jobs.map((j) => [j.link, j])).values()].slice(0, 15);
  } finally {
    await client.close();
  }
}
