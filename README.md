# MCP Tools Hub

An AI-powered file processing platform. Upload files, type a prompt, and Claude automatically selects and chains the right tools to process your request.

## Quick Start

```bash
cp .env.example .env
# Fill in ANTHROPIC_API_KEY in .env

docker compose up --build
```

Open http://localhost in your browser.

## Services

| Service | Port | Description |
|---|---|---|
| nginx | 80 | Reverse proxy |
| web | 3000 | Next.js frontend + Claude orchestration |
| mcp-excel | 8001 | Excel/CSV read, write, analyze |
| mcp-pptx | 8002 | PowerPoint creation |
| mcp-database | 8003 | PostgreSQL queries + CSV import |
| mcp-browser | 8004 | Web scraping, screenshots |
| mcp-pdf | 8005 | PDF read, create, merge |
| postgres | 5432 | PostgreSQL database |

## Example Prompts

- "Summarize the uploaded Excel file and highlight key statistics"
- "Create a PowerPoint presentation from this data with 5 slides"
- "Import this CSV into the database and run a query to find the top 10 rows by sales"
- "Scrape the Wikipedia page for Python and save it as a PDF"
- "Merge these two PDF files together"

## Architecture

```
nginx → Next.js (Claude orchestration)
                ↓ SSE/HTTP
    ┌───────────┴───────────┐
  MCP servers (per tool)   shared volumes
  /uploads  /outputs
```

Claude receives your prompt + file paths, picks tools via `tool_use`, executes them against the MCP servers, and streams the response back.
