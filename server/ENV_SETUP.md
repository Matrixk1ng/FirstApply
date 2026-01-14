# Server Environment Setup

Create a `.env` file in this directory with the following content:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_KEY=your_supabase_anon_key
```

## Getting Supabase Credentials

1. Go to [app.supabase.com](https://app.supabase.com)
2. Select your project (or create a new one)
3. Navigate to: **Settings → API**
4. Copy these values:
   - **Project URL** → `SUPABASE_URL`
   - **anon public** key → `SUPABASE_KEY`

## Example (DO NOT use these - they are placeholders)

```env
SUPABASE_URL=https://abcdefghijklmnop.supabase.co
SUPABASE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFiY2RlZmdoaWprbG1ub3AiLCJyb2xlIjoiYW5vbiIsImlhdCI6MTcwNTAxMjAwMCwiZXhwIjoyMDIwNTg4MDAwfQ.xxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

## Important Notes

- Never commit your `.env` file to git
- The `anon` key is safe to use in client applications
- For production, set these as environment variables in Render's dashboard
