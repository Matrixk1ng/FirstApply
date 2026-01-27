"""
Database Module
===============
Handles all Supabase database operations for FirstApply.
"""

import os
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("Missing SUPABASE_URL or SUPABASE_KEY environment variables")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)


# =============================================================================
# JOBS
# =============================================================================

def get_all_jobs() -> list:
    """Fetch all jobs from database, newest first."""
    try:
        response = supabase.table("jobs").select("*").order("posted_date", desc=True).execute()
        return response.data or []
    except Exception as e:
        print(f"[DB] Error fetching jobs: {e}")
        return []


def get_job_by_id(job_id: int) -> dict | None:
    """Fetch a single job by ID."""
    try:
        response = supabase.table("jobs").select("*").eq("id", job_id).single().execute()
        return response.data
    except Exception as e:
        print(f"[DB] Error fetching job {job_id}: {e}")
        return None


def get_job_by_url(url: str) -> dict | None:
    """Fetch a single job by URL."""
    try:
        response = supabase.table("jobs").select("*").eq("url", url).execute()
        if response.data and len(response.data) > 0:
            return response.data[0]
        return None
    except Exception as e:
        print(f"[DB] Error fetching job by URL: {e}")
        return None


def job_exists(url: str) -> bool:
    """Check if a job with this URL already exists."""
    try:
        response = supabase.table("jobs").select("id").eq("url", url).execute()
        return len(response.data or []) > 0
    except Exception as e:
        print(f"[DB] Error checking job existence: {e}")
        return False


def insert_job(
    title: str,
    company: str,
    url: str,
    posted_date: str,
    description: str = "",
    location: str = "",
    salary: str = "",
    source: str = "",
    skills: list = None,
    tags: list = None,
) -> bool:
    """
    Insert a new job into the database.
    Returns True if successful, False otherwise.
    """
    try:
        job_data = {
            "title": title,
            "company": company,
            "url": url,
            "posted_date": posted_date,
            "description": description or "",
            "location": location or "",
            "salary": salary or "",
            "source": source or "",
            "skills": skills or [],
            "tags": tags or [],
        }
        
        supabase.table("jobs").insert(job_data).execute()
        return True
    except Exception as e:
        print(f"[DB] Error inserting job: {e}")
        return False


def update_job_skills(job_id: int, skills: list, tags: list) -> bool:
    """Update skills and tags for an existing job."""
    try:
        supabase.table("jobs").update({
            "skills": skills,
            "tags": tags,
        }).eq("id", job_id).execute()
        return True
    except Exception as e:
        print(f"[DB] Error updating job skills: {e}")
        return False


def bulk_update_skills(jobs_with_skills: list[dict]) -> int:
    """
    Bulk update skills for multiple jobs.
    Each dict should have: id, skills, tags
    Returns count of successful updates.
    """
    success_count = 0
    for job in jobs_with_skills:
        if update_job_skills(job["id"], job["skills"], job["tags"]):
            success_count += 1
    return success_count


def get_jobs_without_skills() -> list:
    """Fetch jobs that don't have skills extracted yet."""
    try:
        response = supabase.table("jobs").select("*").or_("skills.is.null,skills.eq.{}").execute()
        return response.data or []
    except Exception as e:
        print(f"[DB] Error fetching jobs without skills: {e}")
        return []


def delete_old_jobs(days: int = 30) -> int:
    """Delete jobs older than specified days. Returns count deleted."""
    try:
        from datetime import datetime, timedelta
        cutoff_date = (datetime.now() - timedelta(days=days)).isoformat()
        
        response = supabase.table("jobs").delete().lt("posted_date", cutoff_date).execute()
        return len(response.data or [])
    except Exception as e:
        print(f"[DB] Error deleting old jobs: {e}")
        return 0


# =============================================================================
# PUSH TOKENS
# =============================================================================

def get_all_tokens() -> list[str]:
    """Fetch all push notification tokens."""
    try:
        response = supabase.table("users").select("expo_push_token").not_.is_("expo_push_token", "null").execute()
        return [row["expo_push_token"] for row in (response.data or []) if row.get("expo_push_token")]
    except Exception as e:
        print(f"[DB] Error fetching tokens: {e}")
        return []


def save_token(token: str) -> bool:
    """Save or update a push notification token."""
    try:
        # Upsert based on token
        supabase.table("users").upsert(
            {"expo_push_token": token},
            on_conflict="expo_push_token"
        ).execute()
        return True
    except Exception as e:
        print(f"[DB] Error saving token: {e}")
        return False


def delete_token(token: str) -> bool:
    """Delete a push notification token."""
    try:
        supabase.table("users").delete().eq("expo_push_token", token).execute()
        return True
    except Exception as e:
        print(f"[DB] Error deleting token: {e}")
        return False


# =============================================================================
# STATISTICS
# =============================================================================

def get_job_stats() -> dict:
    """Get statistics about jobs in the database."""
    try:
        all_jobs = get_all_jobs()
        
        # Count by source
        source_counts = {}
        for job in all_jobs:
            source = job.get("source", "unknown")
            source_counts[source] = source_counts.get(source, 0) + 1
        
        # Count by tag
        tag_counts = {}
        for job in all_jobs:
            for tag in job.get("tags", []):
                tag_counts[tag] = tag_counts.get(tag, 0) + 1
        
        # Most common skills
        skill_counts = {}
        for job in all_jobs:
            for skill in job.get("skills", []):
                skill_counts[skill] = skill_counts.get(skill, 0) + 1
        
        top_skills = sorted(skill_counts.items(), key=lambda x: x[1], reverse=True)[:20]
        
        return {
            "total_jobs": len(all_jobs),
            "by_source": source_counts,
            "by_tag": tag_counts,
            "top_skills": dict(top_skills),
        }
    except Exception as e:
        print(f"[DB] Error getting stats: {e}")
        return {}



# Test the module
if __name__ == "__main__":
    print("Testing database connection...")
    jobs = get_all_jobs()
    print(f"Found {len(jobs)} jobs in database")
    
    stats = get_job_stats()
    print(f"Stats: {stats}")