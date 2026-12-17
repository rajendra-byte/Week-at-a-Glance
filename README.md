# Weekly Planner Web App

A responsive, cross-device task management web application designed to streamline weekly planning by combining fast local state with cloud persistence and Google Calendar integration.

Live demo is private to protect personal data; clone and add your own Supabase/Google credentials to run.

## Key Features

- **Responsive Cross-Device Design:** Built to work seamlessly across desktop and mobile browsers (with PWA Home Screen support).
- **Google Calendar Integration:** Authenticates users via Google Identity Services (OAuth 2.0) and connects to the Google Calendar API to dynamically render tasks and events.
- **Hybrid Persistence Layer:** Uses a combination of Supabase (PostgreSQL) for cloud storage and `localStorage` for local caching—resolving payload bottlenecks and keeping the UI fast.
- **Secure Data Access:** Configured with Supabase Row Level Security (RLS) policies to protect user data.
- **Automated Deployment:** Hosted on Vercel with CI/CD wired directly to GitHub.

## Tech Stack

- **Frontend:** HTML, CSS, JavaScript
- **Authentication & Integrations:** Google Identity Services (OAuth 2.0), Google Calendar API
- **Database / Backend:** Supabase (PostgreSQL, Row Level Security)
- **Local Storage:** Browser `localStorage`
- **Hosting & CI/CD:** Vercel, GitHub

## Architecture Overview

1. **Client (`HTML/CSS/JS`):** Renders the weekly planner interface and manages immediate state updates via `localStorage`.
2. **Auth & Calendar Sync:** Handles user sign-in through Google Identity Services and fetches/renders task events via the Google Calendar API.
3. **Cloud Persistence:** Syncs planner data with Supabase (PostgreSQL), protected by Row Level Security policies.
4. **Deployment:** Pushes to GitHub trigger automatic builds and deployments on Vercel.

## Setup & Local Development

1. **Clone the repository**
   ```bash
   git clone <your-repo-url>
   cd <your-repo-folder>
   
2. **Configure environment / API credentials**
   - Create your own Google OAuth 2.0 Client ID and enable the Google Calendar API.
   - Add your Supabase project URL and `anon` public key (with Row Level Security enabled).
   - Replace the placeholder values in your local config / Vercel environment variables.
