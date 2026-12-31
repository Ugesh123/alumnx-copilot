# Alumnx CoPilot

A WhatsApp-style assistant for Alumnx AI Labs, built for the AI FDE Talent Hunt.

**Live app:** https://alumnx-copilot.vercel.app (create an account to try it)

## What it does
- Answers questions about Alumnx from the Knowledge Base only, names the section, and says so when the answer is not there
- Keeps chat history across sessions and understands follow-up questions
- Reads a PDF or Word resume and returns up to 5 matching jobs from the Alumnx Jobs MCP, with fit, skill gaps and apply links
- Collects Happy / Neutral / Not happy feedback, and lets AI rate answers that have none
- Lets an admin answer an unanswered question from the dashboard, so the bot can use it right away
- Shows a dashboard: question types, satisfaction (Human Provided vs AI Evaluated), tokens and cost by stage and by conversation, and unanswered questions

## Architecture
```mermaid
flowchart LR
  U[Browser] --> N[Next.js on Vercel]
  N --> A[Supabase Auth]
  N --> D[(Supabase Postgres + pgvector)]
  N --> G[Gemini via hackathon proxy]
  N --> J[Alumnx Jobs MCP]
```

**Question:** embed the question, run hybrid search (vector + keyword, merged with reciprocal rank fusion), send the top 4 chunks and the recent chat to the model, save the answer and its cost.

**Resume:** extract text, remove emails, phone numbers and links, build a short profile, search jobs by resume and by keyword, rank the results.

## Technical decisions
| Choice | Why |
|---|---|
| One Next.js app | One deployment, no separate backend to keep running |
| `gemini-3.1-flash-lite` | Low cost, good enough for short grounded answers |
| Heading-based chunks, tables kept whole | A fee table is not split from its column names |
| Hybrid search, top 4 | Keyword search catches exact names and amounts, and the model gets far less than the whole document |
| Fixed pipeline, no agent framework | The steps are known in advance, so fewer model calls |
| Job titles and links taken from the MCP reply | The model ranks jobs but cannot make up a link |

## Cost (seen in testing)
- Knowledge Base question: about $0.0004 to $0.0005
- Resume match: about $0.001

The dashboard shows the live figures. Embedding tokens are estimated, because the reply does not include a count.

## Testing
30 questions run against the real search and prompt: **30 of 30 passed**, including 4 the Knowledge Base cannot answer. Model cost for the run: $0.009. The check looks for the expected fact in each answer. See [TEST-RESULTS.md](TEST-RESULTS.md), or run `node --env-file=.env.local scripts/eval.mjs`.

## Security
- Keys and the MCP link are in environment variables only
- The Supabase secret key is used only on the server; row level security blocks direct browser access
- Users can open and rate only their own chats; only admin emails see everyone's analytics
- Only the two job search tools are called, never `post_job`
- The resume file is not stored; the result of the match is
- Daily limit: 30 questions per user, 150 in total

## Limitations
- Scanned (image-only) resumes cannot be read
- AI-rated satisfaction is an estimate
- Job results depend on what the Jobs portal returns

## Run it
1. `npm install`
2. Run `supabase/schema.sql` in the Supabase SQL editor
3. Create `.env.local`:
```
GEMINI_FDE_TALENT_HUNT_KEY=
ALUMNX_MCP_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ADMIN_EMAILS=
```
4. Load the Knowledge Base: `node --env-file=.env.local scripts/ingest.mjs`
5. `npm run dev`
