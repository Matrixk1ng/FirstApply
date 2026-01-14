"""
FirstApply Scraper Module
=========================
Scrapes job listings from We Work Remotely and notifies users of new postings.

Why We Work Remotely?
- Static HTML (no JavaScript rendering required)
- No authentication needed
- Internship-friendly job listings
- Reliable structure for parsing
"""

import requests
from bs4 import BeautifulSoup
from database import job_exists, insert_job, get_all_tokens, delete_token

# Target URL for programming jobs on We Work Remotely
WWR_URL = "https://weworkremotely.com/categories/remote-programming-jobs"

# User-Agent header to mimic a real browser (avoids basic bot blocking)
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
}

# Expo Push Notification API endpoint
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def send_notification(job_title: str, company: str, url: str) -> int:
    """
    Send push notification to all registered devices about a new job.
    
    Uses Expo's Push Notification service which handles delivery to 
    both iOS and Android devices.
    
    Args:
        job_title: The job title to display
        company: The company name
        url: Job URL to open when notification is tapped
        
    Returns:
        Number of notifications successfully sent
    """
    tokens = get_all_tokens()
    
    if not tokens:
        print("[Notification] No registered tokens found")
        return 0
    
    sent_count = 0
    
    for token in tokens:
        try:
            # Expo Push Notification payload format
            payload = {
                "to": token,
                "sound": "default",  # Play default notification sound
                "title": f"New Internship at {company}",
                "body": job_title,
                "data": {"url": url}  # Data passed to app when notification tapped
            }
            
            response = requests.post(
                EXPO_PUSH_URL,
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            
            result = response.json()
            
            # Check for invalid token errors
            # "DeviceNotRegistered" means the app was uninstalled or token expired
            if "data" in result and result["data"]:
                for item in result["data"]:
                    if item.get("status") == "error":
                        error_details = item.get("details", {})
                        if error_details.get("error") == "DeviceNotRegistered":
                            print(f"[Notification] Removing invalid token: {token[:30]}...")
                            delete_token(token)
                        else:
                            print(f"[Notification] Error: {item.get('message')}")
                    elif item.get("status") == "ok":
                        sent_count += 1
            else:
                # Single notification response
                if result.get("status") == "ok" or response.status_code == 200:
                    sent_count += 1
                    
        except Exception as e:
            print(f"[Notification] Failed to send to {token[:30]}...: {e}")
            continue
    
    print(f"[Notification] Sent to {sent_count}/{len(tokens)} devices")
    return sent_count


def scrape_jobs() -> int:
    """
    Scrape We Work Remotely for new job listings.
    
    This function:
    1. Fetches the job listings page
    2. Parses HTML to extract job details
    3. Checks each job against database to find new ones
    4. Inserts new jobs and sends push notifications
    
    Returns:
        Number of new jobs found and processed
    """
    new_jobs_count = 0
    
    try:
        print(f"[Scraper] Fetching jobs from {WWR_URL}")
        
        # Fetch the page with timeout to prevent hanging
        response = requests.get(WWR_URL, headers=HEADERS, timeout=30)
        
        # Handle HTTP errors gracefully
        if response.status_code == 429:
            print("[Scraper] Rate limited (429). Try again later.")
            return 0
        elif response.status_code == 403:
            print("[Scraper] Access forbidden (403). Site may be blocking requests.")
            return 0
        elif response.status_code >= 500:
            print(f"[Scraper] Server error ({response.status_code}). Try again later.")
            return 0
        elif response.status_code != 200:
            print(f"[Scraper] Unexpected status code: {response.status_code}")
            return 0
        
        # Parse HTML with BeautifulSoup
        soup = BeautifulSoup(response.text, "html.parser")
        
        # Find all job listing sections
        # WWR uses <section class="jobs"> containing <li> elements
        job_sections = soup.find_all("section", class_="jobs")
        
        for section in job_sections:
            # Each job is in an <li> with class "feature" or inside an <a> tag
            job_items = section.find_all("li")
            
            for item in job_items:
                try:
                    # Skip view-all links and non-job items
                    if "view-all" in item.get("class", []):
                        continue
                    
                    # Find the job link
                    link = item.find("a", href=True)
                    if not link:
                        continue
                    
                    href = link.get("href", "")
                    
                    # Skip non-job links (ads, view-all, etc.)
                    if not href.startswith("/remote-jobs/"):
                        continue
                    
                    # Build full URL
                    job_url = f"https://weworkremotely.com{href}"
                    
                    # Extract job details from the link structure
                    # WWR structure: <span class="company">Company</span>
                    #               <span class="title">Job Title</span>
                    company_span = link.find("span", class_="company")
                    title_span = link.find("span", class_="title")
                    
                    if not company_span or not title_span:
                        continue
                    
                    company = company_span.get_text(strip=True)
                    title = title_span.get_text(strip=True)
                    
                    # Try to get posted date if available
                    date_span = link.find("span", class_="date") or link.find("time")
                    posted_date = date_span.get_text(strip=True) if date_span else None
                    
                    # Skip if we already have this job (prevents duplicates)
                    if job_exists(job_url):
                        continue
                    
                    # NEW JOB FOUND!
                    print(f"[Scraper] New job: {title} at {company}")
                    
                    # Insert into database
                    if insert_job(title, company, job_url, posted_date):
                        # Send push notification to all users
                        send_notification(title, company, job_url)
                        new_jobs_count += 1
                    
                except Exception as e:
                    # Log error but continue processing other jobs
                    print(f"[Scraper] Error parsing job item: {e}")
                    continue
        
        print(f"[Scraper] Completed. Found {new_jobs_count} new jobs.")
        return new_jobs_count
        
    except requests.exceptions.Timeout:
        print("[Scraper] Request timed out. Site may be slow.")
        return 0
    except requests.exceptions.ConnectionError:
        print("[Scraper] Connection error. Check internet connection.")
        return 0
    except Exception as e:
        # Catch-all for unexpected errors - don't crash the server
        print(f"[Scraper] Unexpected error: {e}")
        return 0


def send_test_notification(token: str = None) -> int:
    """
    Send a test notification to verify push notification setup.
    
    Args:
        token: Specific token to test. If None, sends to all registered tokens.
        
    Returns:
        Number of notifications sent
    """
    tokens = [token] if token else get_all_tokens()
    
    if not tokens:
        print("[Test] No tokens to send to")
        return 0
    
    sent_count = 0
    
    for t in tokens:
        if not t:  # Skip None tokens
            continue
        try:
            payload = {
                "to": t,
                "sound": "default",
                "title": "FirstApply Test",
                "body": "Push notifications are working!",
                "data": {"test": True}
            }
            
            response = requests.post(
                EXPO_PUSH_URL,
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            
            if response.status_code == 200:
                sent_count += 1
                print(f"[Test] Sent to {t[:30]}...")
            else:
                print(f"[Test] Failed: {response.text}")
                
        except Exception as e:
            print(f"[Test] Error: {e}")
            continue
    
    return sent_count
