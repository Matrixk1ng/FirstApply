"""
FirstApply Multi-ATS Scraper
============================
Scrapes internships directly from ATS APIs (Greenhouse, Lever, Ashby).

WHY THIS APPROACH?
------------------
1. SPEED: Jobs appear within MINUTES of posting (vs 12-48 hours on aggregators)
2. NO RATE LIMITING: These are public APIs designed for job boards
3. ACCURATE DATES: Real `updated_at` timestamps, not "2 days ago"
4. SOURCE OF TRUTH: You're hitting the original source, not a delayed copy

The key insight: Companies post to their ATS first, THEN it propagates to 
LinkedIn/Indeed/GitHub repos. By hitting the ATS directly, you're first in line.
"""

import os
import requests
import time
import random
from datetime import datetime
from typing import List, Dict, Optional
from database import job_exists, insert_job, get_all_tokens
from apify_client import ApifyClient

# =============================================================================
# CONFIGURATION
# =============================================================================


# Initialize the ApifyClient with your Apify API token
apifyKEY = os.getenv("Apify-LinkedIn-KEY")
client = ApifyClient(apifyKEY)

# Expo Push Notification endpoint
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"

# Request headers (minimal, these APIs are public)
HEADERS = {
    "User-Agent": "FirstApply Job Tracker/1.0",
    "Accept": "application/json",
}

# Keywords to filter for internships (case-insensitive)
INTERN_KEYWORDS = ["intern", "internship", "co-op", "coop"]

# =============================================================================
# COMPANY LISTS BY ATS
# =============================================================================
# 
# HOW TO FIND A COMPANY'S ATS:
# 1. Go to their careers page
# 2. Click on a job posting
# 3. Check the URL:
#    - boards.greenhouse.io/{company} or job-boards.greenhouse.io/{company} → Greenhouse
#    - jobs.lever.co/{company} → Lever  
#    - jobs.ashbyhq.com/{company} → Ashby
#
# HOW TO FIND THE BOARD TOKEN:
# - Greenhouse: The {company} part of the URL (e.g., "stripe" from boards.greenhouse.io/stripe)
# - Lever: Same as above (e.g., "netflix" from jobs.lever.co/netflix)
# - Ashby: Same as above (e.g., "notion" from jobs.ashbyhq.com/notion)
#
# TIP: Focus on MID-TIER companies. FAANG gets 10,000+ applicants.
#      Mid-tier tech companies (Series B-D startups, established but not hyped)
#      often have great intern programs with way less competition.

GREENHOUSE_COMPANIES = [
    # Tech - Mid Tier (Sweet Spot)
    "webflow",
    "figma",
    "notion",
    "airtable",
    "canva",
    "mongodb",
    "datadog",
    "twilio",
    "plaid",
    "gusto",
    "brex",
    "ramp",
    "rippling",
    "lattice",
    "amplitude",
    "mixpanel",
    "segment",
    "contentful",
    "algolia",
    "launchdarkly",
    "snyk",
    "grafana",
    "hashicorp",
    "cockroachlabs",
    "timescale",
    "planetscale",
    "supabase",
    "vercel",
    "netlify",
    "render",
    
    # Fintech
    "stripe",
    "coinbase",
    "robinhood", 
    "chime",
    "sofi",
    "affirm",
    "marqeta",
    "plaid",
    "moderntreasury",
    
    # E-commerce / Consumer
    "instacart",
    "doordash",
    "grubhub",
    "wayfair",
    "etsy",
    "poshmark",
    "mercari",
    "faire",
    "goat",
    "stockx",
    
    # Enterprise / B2B
    "hubspot",
    "zendesk",
    "intercom",
    "drift",
    "gong",
    "outreach",
    "salesloft",
    "clari",
    "highspot",
    
    # Health Tech
    "oscar",
    "ro",
    "hims",
    "nurx",
    "cerebral",
    "headspace",
    "calm",
    
    # Gaming / Media
    "discord",
    "roblox",
    "epicgames",
    "unity",
    
    # AI / ML
    "anthropic",
    "openai",
    "cohere",
    "huggingface",
    "scale",
    "labelbox",
    "weights-and-biases",
    
    # Trading (Competitive but good pay)
    "imc",
    "citadel",
    "twosigma",
    "janestreet",
    "hudsonrivertrading",
]

LEVER_COMPANIES = [
    # Tech
    "netflix",
    "figma",
    "anduril",
    "shieldai",
    "relativityspace",
    "astranis",
    "boom",
    "jobyaviation",
    "zipline",
    "nuro",
    "cruise",
    "aurora",
    "waymo",  
    "weride",
    
    # Startups
    "brilliant",
    "replit",
    "retool",
    "linear",
    "raycast",
    "superhuman",
    "coda",
    "loom",
    "miro",
    "clickup",
    "monday",
    
    # Fintech
    "mercury",
    "ramp",
    "brex",
    "carta",
    "pilot",
    
    # Enterprise
    "databricks",
    "snowflake",
    "dbt-labs",
    "fivetran",
    "airbyte",
    
    # Gaming
    "riotgames",
    "epicgames",
    
    # Defense Tech
    "palantir",
    "anduril",
    "shieldai",
    
    # Other
    "reddit",
    "pinterest",
    "snap",
    "spotify",
    "duolingo",
]

ASHBY_COMPANIES = [
    # Ashby is popular with newer, well-funded startups
    "anthropic",
    "notion",
    "figma",
    "linear",
    "vercel",
    "supabase",
    "resend",
    "cal",
    "posthog",
    "dagster",
    "prefect",
    "modal",
    "replicate",
    "perplexity",
    "cursor",
    "codeium",
    "sourcegraph",
    "gitpod",
    "railway",
    "render",
    "fly",
    "deno",
    "bun",
    "prisma",
    "planetscale",
    "neon",
    "turso",
    "upstash",
    "inngest",
    "trigger",
    "temporal",
]


# =============================================================================
# NOTIFICATION FUNCTIONS
# =============================================================================

def send_notification(job_title: str, company: str, url: str) -> int:
    """
    Send push notification to all registered devices.
    
    Returns number of notifications sent.
    """
    tokens = get_all_tokens()
    if not tokens:
        print(f"[Notify] No tokens registered, skipping notification")
        return 0
    
    sent_count = 0
    for token in tokens:
        try:
            payload = {
                "to": token,
                "sound": "default",
                "title": f"🚀 New Intern Role at {company}",
                "body": job_title,
                "data": {"url": url},
                "priority": "high",
            }
            response = requests.post(EXPO_PUSH_URL, json=payload, timeout=10)
            
            # Check for invalid tokens
            if response.ok:
                data = response.json()
                if "data" in data and data["data"].get("status") == "error":
                    error = data["data"].get("details", {}).get("error", "")
                    if error == "DeviceNotRegistered":
                        from database import delete_token
                        delete_token(token)
                        print(f"[Notify] Removed invalid token: {token[:30]}...")
                        continue
            
            sent_count += 1
            
        except Exception as e:
            print(f"[Notify] Error sending to {token[:30]}...: {e}")
            continue
    
    print(f"[Notify] Sent {sent_count} notifications for: {job_title} at {company}")
    return sent_count


def send_test_notification(token: str = None) -> int:
    """Send a test notification to verify push notifications work."""
    tokens = [token] if token else get_all_tokens()
    count = 0
    
    for t in tokens:
        if t:
            try:
                requests.post(EXPO_PUSH_URL, json={
                    "to": t,
                    "sound": "default",
                    "title": "🧪 FirstApply Test",
                    "body": "Push notifications are working!",
                    "data": {"test": True}
                }, timeout=10)
                count += 1
            except Exception:
                continue
    
    return count


# =============================================================================
# ATS SCRAPERS
# =============================================================================

def is_internship(title: str) -> bool:
    """Check if job title indicates an internship position."""
    title_lower = title.lower().split()
    return any(keyword in title_lower for keyword in INTERN_KEYWORDS)


def scrape_greenhouse(company: str) -> List[Dict]:
    """
    Scrape jobs from a Greenhouse job board.
    
    API Docs: https://developers.greenhouse.io/job-board.html
    Endpoint: GET https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs
    
    Returns list of job dicts: {title, company, url, posted_date, source}
    """
    jobs = []
    url = f"https://boards-api.greenhouse.io/v1/boards/{company}/jobs?content=true"
    
    try:
        response = requests.get(url, headers=HEADERS, timeout=15)
        
        if response.status_code == 404:
            # Company doesn't exist or has no public board
            return []
        
        if response.status_code != 200:
            print(f"[Greenhouse] {company}: HTTP {response.status_code}")
            return []
        
        data = response.json()
        
        for job in data.get("jobs", []):
            title = job.get("title", "")
            
            # Filter for internships only
            if not is_internship(title):
                continue
            
            job_url = job.get("absolute_url", "")
            updated_at = job.get("updated_at", "")
            
            # Parse the date for display
            posted_date = "Recently"
            if updated_at:
                try:
                    dt = datetime.fromisoformat(updated_at.replace("Z", "+00:00"))
                    posted_date = dt.strftime("%Y-%m-%d %H:%M")
                except:
                    posted_date = updated_at[:10] if len(updated_at) >= 10 else "Recently"
            
            jobs.append({
                "title": title,
                "company": company.replace("-", " ").title(),
                "url": job_url,
                "posted_date": posted_date,
                "source": "greenhouse",
            })
        
        return jobs
        
    except requests.exceptions.Timeout:
        print(f"[Greenhouse] {company}: Timeout")
        return []
    except Exception as e:
        print(f"[Greenhouse] {company}: Error - {e}")
        return []


def scrape_lever(company: str) -> List[Dict]:
    """
    Scrape jobs from a Lever job board.
    
    API Docs: https://github.com/lever/postings-api
    Endpoint: GET https://api.lever.co/v0/postings/{company}
    
    Returns list of job dicts: {title, company, url, posted_date, source}
    """
    jobs = []
    url = f"https://api.lever.co/v0/postings/{company}?mode=json"
    
    try:
        response = requests.get(url, headers=HEADERS, timeout=15)
        
        if response.status_code == 404:
            return []
        
        if response.status_code != 200:
            print(f"[Lever] {company}: HTTP {response.status_code}")
            return []
        
        data = response.json()
        
        for job in data:
            title = job.get("text", "")
            
            # Filter for internships only
            if not is_internship(title):
                continue
            
            job_url = job.get("hostedUrl", "")
            created_at = job.get("createdAt", 0)
            
            # Lever uses milliseconds timestamp
            posted_date = "Recently"
            if created_at:
                try:
                    dt = datetime.fromtimestamp(created_at / 1000)
                    posted_date = dt.strftime("%Y-%m-%d %H:%M")
                except:
                    pass
            
            jobs.append({
                "title": title,
                "company": company.replace("-", " ").title(),
                "url": job_url,
                "posted_date": posted_date,
                "source": "lever",
            })
        
        return jobs
        
    except requests.exceptions.Timeout:
        print(f"[Lever] {company}: Timeout")
        return []
    except Exception as e:
        print(f"[Lever] {company}: Error - {e}")
        return []


def scrape_ashby(company: str) -> List[Dict]:
    """
    Scrape jobs from an Ashby job board.
    
    API Docs: https://developers.ashbyhq.com/docs/public-job-posting-api
    Endpoint: GET https://api.ashbyhq.com/posting-api/job-board/{company}
    
    Returns list of job dicts: {title, company, url, posted_date, source}
    """
    jobs = []
    url = f"https://api.ashbyhq.com/posting-api/job-board/{company}?includeCompensation=true"
    
    try:
        response = requests.get(url, headers=HEADERS, timeout=15)
        
        if response.status_code == 404:
            return []
        
        if response.status_code != 200:
            print(f"[Ashby] {company}: HTTP {response.status_code}")
            return []
        
        data = response.json()
        
        for job in data.get("jobs", []):
            title = job.get("title", "")
            
            # Filter for internships only
            if not is_internship(title):
                continue
            
            job_url = job.get("jobUrl", "")
            published_at = job.get("publishedAt", "")
            
            # Parse the date
            posted_date = "Recently"
            if published_at:
                try:
                    dt = datetime.fromisoformat(published_at.replace("Z", "+00:00"))
                    posted_date = dt.strftime("%Y-%m-%d %H:%M")
                except:
                    posted_date = published_at[:10] if len(published_at) >= 10 else "Recently"
            
            # Get compensation if available
            comp = job.get("compensation", {})
            comp_summary = comp.get("compensationTierSummary", "") if comp else ""
            
            display_title = title
            if comp_summary:
                display_title = f"{title} ({comp_summary})"
            
            jobs.append({
                "title": display_title,
                "company": company.replace("-", " ").title(),
                "url": job_url,
                "posted_date": posted_date,
                "source": "ashby",
            })
        
        return jobs
        
    except requests.exceptions.Timeout:
        print(f"[Ashby] {company}: Timeout")
        return []
    except Exception as e:
        print(f"[Ashby] {company}: Error - {e}")
        return []


# =============================================================================
# MAIN SCRAPER FUNCTION
# =============================================================================

def scrape_jobs() -> int:
    """
    Main scraping function. Scrapes all configured companies across all ATS platforms.
    
    Returns: Number of NEW jobs found and saved.
    """
    new_jobs_count = 0
    all_jobs = []
    
    print(f"\n{'='*60}")
    print(f"[Scraper] Starting scrape at {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"{'='*60}")
    
    # -------------------------------------------------------------------------
    # Scrape Greenhouse companies
    # -------------------------------------------------------------------------
    print(f"\n[Scraper] Scraping {len(GREENHOUSE_COMPANIES)} Greenhouse companies...")
    for company in GREENHOUSE_COMPANIES:
        jobs = scrape_greenhouse(company)
        if jobs:
            print(f"  ✓ {company}: {len(jobs)} internships")
            all_jobs.extend(jobs)
        # Small delay to be respectful (though not strictly necessary)
        time.sleep(random.uniform(0.1, 0.3))
    
    # -------------------------------------------------------------------------
    # Scrape Lever companies
    # -------------------------------------------------------------------------
    print(f"\n[Scraper] Scraping {len(LEVER_COMPANIES)} Lever companies...")
    for company in LEVER_COMPANIES:
        jobs = scrape_lever(company)
        if jobs:
            print(f"  ✓ {company}: {len(jobs)} internships")
            all_jobs.extend(jobs)
        time.sleep(random.uniform(0.1, 0.3))
    
    # -------------------------------------------------------------------------
    # Scrape Ashby companies
    # -------------------------------------------------------------------------
    print(f"\n[Scraper] Scraping {len(ASHBY_COMPANIES)} Ashby companies...")
    for company in ASHBY_COMPANIES:
        jobs = scrape_ashby(company)
        if jobs:
            print(f"  ✓ {company}: {len(jobs)} internships")
            all_jobs.extend(jobs)
        time.sleep(random.uniform(0.1, 0.3))
    # -------------------------------------------------------------------------
    # Scrape LinkedIN
    # -------------------------------------------------------------------------
    print(f"\n[Scraper] Scraping LinkedIN for internships...")
    try:
        run_input = {
            "urls": ["https://www.linkedin.com/jobs/search?keywords=Software%20Engineer%20Intern&location=United%20States&geoId=103644278&f_E=1&f_TPR=r86400&sortBy=DD&position=1&pageNum=0"],
            "count": 100,
        }
        run = client.actor("curious_coder/linkedin-jobs-scraper").call(run_input=run_input)
       
        dataset = client.dataset(run["defaultDatasetId"])
        items = dataset.list_items().items
        
        for item in items:
            title = item.get("title", "")
            company = item.get("companyName", "")
            job_url = item.get("applyUrl", "")
            posted_date = item.get("postedAt", "")
            
            all_jobs.append({
                "title": title,
                "company": company,
                "url": job_url,
                "posted_date": posted_date,
                "source": "linkedin",
            })
        
        print(f"  ✓ LinkedIN: {len(items)} internships")
    except Exception as e:
        print(f"[LinkedIN] Error scraping LinkedIN: {e}")
    # -------------------------------------------------------------------------
    # Process and save new jobs
    # -------------------------------------------------------------------------
    print(f"\n[Scraper] Found {len(all_jobs)} total internships. Checking for new ones...")
    
    new_jobs = []
    for job in all_jobs:
        # Check if we've already seen this job (by URL)
        if job_exists(job["url"]):
            continue
        
        # New job! Save it
        print(f"\n  🆕 NEW: {job['company']} - {job['title']}")
        
        if insert_job(job["title"], job["company"], job["url"], job["posted_date"]):
            new_jobs.append(job)

    # Send notifications (limit to avoid spam)
    if len(new_jobs) == 1:
        # Single job - send specific notification
        job = new_jobs[0]
        send_notification(job["title"], job["company"], job["url"])
    elif len(new_jobs) <= 3:
        # 2-3 jobs - send each one
        for job in new_jobs:
            send_notification(job["title"], job["company"], job["url"])
    elif len(new_jobs) > 3:
        # Many jobs - send summary only
        send_notification(
            f"{len(new_jobs)} new internships posted!",
            "Open FirstApply to view",
            None
        )

    new_jobs_count = len(new_jobs)
    
    
    # -------------------------------------------------------------------------
    # Summary
    # -------------------------------------------------------------------------
    print(f"\n{'='*60}")
    print(f"[Scraper] Complete! Found {new_jobs_count} NEW internships.")
    print(f"[Scraper] Total companies scraped: {len(GREENHOUSE_COMPANIES) + len(LEVER_COMPANIES) + len(ASHBY_COMPANIES)}")
    print(f"{'='*60}\n")
    
    return new_jobs_count


# =============================================================================
# UTILITY FUNCTIONS
# =============================================================================

def get_company_jobs(company: str, ats: str = "greenhouse") -> List[Dict]:
    """
    Get jobs from a specific company. Useful for testing.
    
    Args:
        company: Company board token (e.g., "stripe", "netflix")
        ats: One of "greenhouse", "lever", "ashby"
    
    Returns: List of job dicts
    """
    scrapers = {
        "greenhouse": scrape_greenhouse,
        "lever": scrape_lever,
        "ashby": scrape_ashby,
    }
    
    scraper = scrapers.get(ats.lower())
    if not scraper:
        raise ValueError(f"Unknown ATS: {ats}. Use one of: {list(scrapers.keys())}")
    
    return scraper(company)


def discover_company_ats(career_page_url: str) -> Optional[str]:
    """
    Try to discover which ATS a company uses from their careers page URL.
    
    Args:
        career_page_url: URL like "https://boards.greenhouse.io/stripe"
    
    Returns: "greenhouse", "lever", "ashby", or None
    """
    url_lower = career_page_url.lower()
    
    if "greenhouse.io" in url_lower:
        return "greenhouse"
    elif "lever.co" in url_lower:
        return "lever"
    elif "ashbyhq.com" in url_lower:
        return "ashby"
    elif "workday" in url_lower:
        return "workday"  # Not currently supported
    else:
        return None


# =============================================================================
# CLI / TESTING
# =============================================================================

if __name__ == "__main__":
    """
    Run directly for testing:
        python scraper.py
    """
    print("FirstApply Multi-ATS Scraper")
    print("="*40)
    
    # Test individual company
    print("\nTesting Greenhouse (Stripe):")
    jobs = get_company_jobs("stripe", "greenhouse")
    for j in jobs[:3]:
        print(f"  - {j['title']}")
    
    print("\nTesting Lever (Netflix):")
    jobs = get_company_jobs("netflix", "lever")
    for j in jobs[:3]:
        print(f"  - {j['title']}")
    
    print("\nTesting Ashby (Linear):")
    jobs = get_company_jobs("linear", "ashby")
    for j in jobs[:3]:
        print(f"  - {j['title']}")
    
    print("\n" + "="*40)
    print("To run full scrape, call scrape_jobs()")