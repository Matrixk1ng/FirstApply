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
"""

import os
import requests
import time
import random
import re
import html
from datetime import datetime
from typing import List, Dict, Optional
from database import job_exists, insert_job, get_all_tokens
from apify_client import ApifyClient
from skills_extractor import extract_skills, extract_tags

# Optional: BeautifulSoup for better HTML cleaning
try:
    from bs4 import BeautifulSoup
    HAS_BS4 = True
except ImportError:
    HAS_BS4 = False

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

GREENHOUSE_COMPANIES = [
    # Tech - Mid Tier (Sweet Spot)
    "webflow", "figma", "notion", "airtable", "canva", "mongodb", "datadog",
    "twilio", "plaid", "gusto", "brex", "ramp", "rippling", "lattice",
    "amplitude", "mixpanel", "segment", "contentful", "algolia", "launchdarkly",
    "snyk", "grafana", "hashicorp", "cockroachlabs", "timescale", "planetscale",
    "supabase", "vercel", "netlify", "render",
    # Fintech
    "stripe", "coinbase", "robinhood", "chime", "sofi", "affirm", "marqeta",
    "moderntreasury",
    # E-commerce / Consumer
    "instacart", "doordash", "grubhub", "wayfair", "etsy", "poshmark",
    "mercari", "faire", "goat", "stockx",
    # Enterprise / B2B
    "hubspot", "zendesk", "intercom", "drift", "gong", "outreach",
    "salesloft", "clari", "highspot",
    # Health Tech
    "oscar", "ro", "hims", "nurx", "cerebral", "headspace", "calm",
    # Gaming / Media
    "discord", "roblox", "epicgames", "unity",
    # AI / ML
    "anthropic", "openai", "cohere", "huggingface", "scale", "labelbox",
    "weights-and-biases",
    # Trading
    "imc", "citadel", "twosigma", "janestreet", "hudsonrivertrading",
]

LEVER_COMPANIES = [
    "netflix", "figma", "anduril", "shieldai", "relativityspace", "astranis",
    "boom", "jobyaviation", "zipline", "nuro", "cruise", "aurora", "waymo",
    "weride", "brilliant", "replit", "retool", "linear", "raycast",
    "superhuman", "coda", "loom", "miro", "clickup", "monday", "mercury",
    "ramp", "brex", "carta", "pilot", "databricks", "snowflake", "dbt-labs",
    "fivetran", "airbyte", "riotgames", "epicgames", "palantir", "anduril",
    "shieldai", "reddit", "pinterest", "snap", "spotify", "duolingo",
]

ASHBY_COMPANIES = [
    "anthropic", "notion", "figma", "linear", "vercel", "supabase", "resend",
    "cal", "posthog", "dagster", "prefect", "modal", "replicate", "perplexity",
    "cursor", "codeium", "sourcegraph", "gitpod", "railway", "render", "fly",
    "deno", "bun", "prisma", "planetscale", "neon", "turso", "upstash",
    "inngest", "trigger", "temporal",
]


# =============================================================================
# HTML CLEANING UTILITIES
# =============================================================================

def clean_html(html_content: str) -> str:
    """
    Convert HTML job description to clean readable text.
    """
    if not html_content:
        return ""
    
    text = html_content
    
    # Try BeautifulSoup first (best results)
    try:
        from bs4 import BeautifulSoup
        soup = BeautifulSoup(text, 'html.parser')
        text = soup.get_text(separator=' ')
    except:
        # Fallback: aggressive regex cleaning
        # Remove script and style tags with content
        text = re.sub(r'<script[^>]*>.*?</script>', '', text, flags=re.DOTALL | re.IGNORECASE)
        text = re.sub(r'<style[^>]*>.*?</style>', '', text, flags=re.DOTALL | re.IGNORECASE)
        
        # Replace block elements with newlines
        text = re.sub(r'<br\s*/?>', '\n', text, flags=re.IGNORECASE)
        text = re.sub(r'</(p|div|h[1-6]|li|tr)>', '\n', text, flags=re.IGNORECASE)
        
        # Remove ALL tags (anything between < and >)
        text = re.sub(r'<[^>]+>', '', text)
    
    # Decode HTML entities
    text = html.unescape(text)
    
    # Clean up whitespace
    text = re.sub(r'[ \t]+', ' ', text)
    text = re.sub(r'\n[ \t]+', '\n', text)
    text = re.sub(r'[ \t]+\n', '\n', text)
    text = re.sub(r'\n{3,}', '\n\n', text)
    text = text.strip()
    
    # Truncate if too long
    
    return text


def extract_salary(description: str) -> Optional[str]:
    """
    Try to extract salary/compensation info from description.
    Returns salary string or None.
    """
    if not description:
        return None
    
    # Common salary patterns
    patterns = [
        r'\$[\d,]+(?:\s*-\s*\$?[\d,]+)?(?:\s*(?:per|/)\s*(?:hour|hr|year|yr|annually))?',
        r'[\d,]+(?:\s*-\s*[\d,]+)?\s*(?:USD|per hour|/hr|/hour|per year|/year)',
        r'(?:salary|compensation|pay)[\s:]+\$?[\d,]+(?:\s*-\s*\$?[\d,]+)?',
    ]
    
    for pattern in patterns:
        match = re.search(pattern, description, re.IGNORECASE)
        if match:
            return match.group(0).strip()
    
    return None


# =============================================================================
# NOTIFICATION FUNCTIONS
# =============================================================================

def send_notification(job_title: str, company: str, url: str) -> int:
    """Send push notification to all registered devices."""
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
    Endpoint: GET https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs?content=true
    
    The content=true parameter includes job descriptions.
    """
    jobs = []
    url = f"https://boards-api.greenhouse.io/v1/boards/{company}/jobs?content=true"
    
    try:
        response = requests.get(url, headers=HEADERS, timeout=15)
        
        if response.status_code == 404:
            return []
        
        if response.status_code != 200:
            print(f"[Greenhouse] {company}: HTTP {response.status_code}")
            return []
        
        data = response.json()
        
        for job in data.get("jobs", []):
            title = job.get("title", "")
            
            if not is_internship(title):
                continue
            
            job_url = job.get("absolute_url", "")
            updated_at = job.get("updated_at", "")
            
            # Get description HTML and clean it
            description_html = job.get("content", "")
            description = clean_html(description_html)
            
            # Try to extract salary from description
            salary = extract_salary(description)
            
            # Get location
            location = job.get("location", {}).get("name", "")
            
            # Parse the date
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
                "description": description,
                "location": location,
                "salary": salary,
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
            
            if not is_internship(title):
                continue
            
            job_url = job.get("hostedUrl", "")
            created_at = job.get("createdAt", 0)
            
            # Lever has descriptionPlain (no HTML) and description (with HTML)
            # Prefer descriptionPlain when available
            description = job.get("descriptionPlain", "")
            
            # If no plain description, fall back to cleaning HTML
            if not description:
                description_html = job.get("description", "")
                description = clean_html(description_html)
            
            # Also get lists (requirements, responsibilities, etc.)
            lists = job.get("lists", [])
            for lst in lists:
                list_title = lst.get("text", "")
                list_content = lst.get("content", "")
                if list_title and list_content:
                    # Clean list content and append
                    clean_content = clean_html(list_content)
                    description += f"\n\n{list_title}\n{clean_content}"
            salary = extract_salary(description)
            
            # Get location from categories
            categories = job.get("categories", {})
            location = categories.get("location", "")
            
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
                "description": description,
                "location": location,
                "salary": salary,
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
            
            if not is_internship(title):
                continue
            
            job_url = job.get("jobUrl", "")
            published_at = job.get("publishedAt", "")
            
            # Get description
            description_html = job.get("descriptionHtml", "") or job.get("description", "")
            description = clean_html(description_html)
            
            # Get compensation
            comp = job.get("compensation", {})
            salary = None
            if comp:
                salary = comp.get("compensationTierSummary", "")
            if not salary:
                salary = extract_salary(description)
            
            # Get location
            location = job.get("location", "")
            
            # Parse the date
            posted_date = "Recently"
            if published_at:
                try:
                    dt = datetime.fromisoformat(published_at.replace("Z", "+00:00"))
                    posted_date = dt.strftime("%Y-%m-%d %H:%M")
                except:
                    posted_date = published_at[:10] if len(published_at) >= 10 else "Recently"
            
            display_title = title
            if salary:
                display_title = f"{title} ({salary})"
            
            jobs.append({
                "title": display_title,
                "company": company.replace("-", " ").title(),
                "url": job_url,
                "posted_date": posted_date,
                "description": description,
                "location": location,
                "salary": salary,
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
    all_jobs = []
    
    print(f"\n{'='*60}")
    print(f"[Scraper] Starting scrape at {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"{'='*60}")
    
    # Scrape Greenhouse
    print(f"\n[Scraper] Scraping {len(GREENHOUSE_COMPANIES)} Greenhouse companies...")
    for company in GREENHOUSE_COMPANIES:
        jobs = scrape_greenhouse(company)
        if jobs:
            print(f"  ✓ {company}: {len(jobs)} internships")
            all_jobs.extend(jobs)
        time.sleep(random.uniform(0.1, 0.3))
    
    # Scrape Lever
    print(f"\n[Scraper] Scraping {len(LEVER_COMPANIES)} Lever companies...")
    for company in LEVER_COMPANIES:
        jobs = scrape_lever(company)
        if jobs:
            print(f"  ✓ {company}: {len(jobs)} internships")
            all_jobs.extend(jobs)
        time.sleep(random.uniform(0.1, 0.3))
    
    # Scrape Ashby
    print(f"\n[Scraper] Scraping {len(ASHBY_COMPANIES)} Ashby companies...")
    for company in ASHBY_COMPANIES:
        jobs = scrape_ashby(company)
        if jobs:
            print(f"  ✓ {company}: {len(jobs)} internships")
            all_jobs.extend(jobs)
        time.sleep(random.uniform(0.1, 0.3))
    
    # Scrape LinkedIn
    print(f"\n[Scraper] Scraping LinkedIn for internships...")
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
            job_url = item.get("applyUrl", "") or item.get("jobUrl", "")
            posted_date = item.get("postedAt", "")
            description = item.get("descriptionText", "")
            location = item.get("location", "")
            salary = item.get("salary", "") or extract_salary(description)
            if company == "Lensa" or company == "lensa" or company == "Jobs via Dice":
                continue 
            all_jobs.append({
                "title": title,
                "company": company,
                "url": job_url,
                "posted_date": posted_date,
                "description": clean_html(description) if description else "",
                "location": location,
                "salary": salary,
                "source": "linkedin",
            })
        
        print(f"  ✓ LinkedIn: {len(items)} internships")
    except Exception as e:
        print(f"[LinkedIn] Error scraping LinkedIn: {e}")
    
    # Process and save new jobs
    print(f"\n[Scraper] Found {len(all_jobs)} total internships. Checking for new ones...")
    
    new_jobs = []
    for job in all_jobs:
        if job_exists(job["url"]):
            continue
        
        print(f"\n  🆕 NEW: {job['company']} - {job['title']}")
        process_job(job)
        # Insert with description
        if insert_job(
            job["title"], 
            job["company"], 
            job["url"], 
            job["posted_date"],
            job.get("description", ""),
            job.get("location", ""),
            job.get("salary", ""),
            job.get("source", ""),
            job.get("skills", []),
            job.get("tags", []),
        ):
            new_jobs.append(job)
    
    # Send notifications (limit to avoid spam)
    if len(new_jobs) == 1:
        job = new_jobs[0]
        send_notification(job["title"], job["company"], job["url"])
    elif len(new_jobs) <= 3:
        for job in new_jobs:
            send_notification(job["title"], job["company"], job["url"])
    elif len(new_jobs) > 3:
        send_notification(
            f"{len(new_jobs)} new internships posted!",
            "Open FirstApply to view",
            None
        )
    
    new_jobs_count = len(new_jobs)
    
    print(f"\n{'='*60}")
    print(f"[Scraper] Complete! Found {new_jobs_count} NEW internships.")
    print(f"[Scraper] Total companies scraped: {len(GREENHOUSE_COMPANIES) + len(LEVER_COMPANIES) + len(ASHBY_COMPANIES)}")
    print(f"{'='*60}\n")
    
    return new_jobs_count


# =============================================================================
# UTILITY FUNCTIONS
# =============================================================================
def process_job(job_data):
    description = job_data.get("description", "")
    title = job_data.get("title", "")
    
    job_data["skills"] = extract_skills(description)
    job_data["tags"] = extract_tags(title, description)
    
    return job_data


def get_company_jobs(company: str, ats: str = "greenhouse") -> List[Dict]:
    """Get jobs from a specific company. Useful for testing."""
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
    """Try to discover which ATS a company uses from their careers page URL."""
    url_lower = career_page_url.lower()
    
    if "greenhouse.io" in url_lower:
        return "greenhouse"
    elif "lever.co" in url_lower:
        return "lever"
    elif "ashbyhq.com" in url_lower:
        return "ashby"
    elif "workday" in url_lower:
        return "workday"
    else:
        return None


if __name__ == "__main__":
    print("FirstApply Multi-ATS Scraper")
    print("="*40)
    
    # Test with description
    print("\nTesting Greenhouse (Stripe) with description:")
    jobs = get_company_jobs("stripe", "greenhouse")
    if jobs:
        j = jobs[0]
        print(f"  Title: {j['title']}")
        print(f"  Location: {j.get('location', 'N/A')}")
        print(f"  Salary: {j.get('salary', 'N/A')}")
        print(f"  Description preview: {j.get('description', '')[:200]}...")
    
    print("\n" + "="*40)
    print("To run full scrape, call scrape_jobs()")