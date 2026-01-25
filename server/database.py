"""
Database module for FirstApply
==============================
Handles all Supabase database operations.
"""

import os
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)


# =============================================================================
# JOBS TABLE
# =============================================================================

def job_exists(url: str) -> bool:
    """Check if a job with this URL already exists."""
    try:
        result = supabase.table("jobs").select("id").eq("url", url).execute()
        return len(result.data) > 0
    except Exception as e:
        print(f"[DB] Error checking job: {e}")
        return False


def insert_job(title: str, company: str, url: str, posted_date: str, 
               description: str = "", location: str = "", salary: str = "", source: str = "") -> bool:
    """Insert a new job into the database."""
    try:
        supabase.table("jobs").insert({
            "title": title,
            "company": company,
            "url": url,
            "posted_date": posted_date,
            "description": description or "",
            "location": location or "",
            "salary": salary or "",
            "source": source or ""
        }).execute()
        return True
    except Exception as e:
        print(f"[DB] Error inserting job: {e}")
        return False


def get_all_jobs():
    """Get all jobs, newest first."""
    try:
        result = supabase.table("jobs").select("*").order("created_at", desc=True).execute()
        return result.data
    except Exception as e:
        print(f"[DB] Error fetching jobs: {e}")
        return []


def get_job_by_url(url: str):
    """Get a single job by URL."""
    try:
        result = supabase.table("jobs").select("*").eq("url", url).single().execute()
        return result.data
    except Exception as e:
        print(f"[DB] Error fetching job: {e}")
        return None


def get_job_by_id(job_id: int):
    """Get a single job by ID."""
    try:
        result = supabase.table("jobs").select("*").eq("id", job_id).single().execute()
        return result.data
    except Exception as e:
        print(f"[DB] Error fetching job: {e}")
        return None


# =============================================================================
# PUSH TOKENS TABLE
# =============================================================================

def save_token(token: str) -> bool:
    """Save a push notification token."""
    try:
        # Check if token already exists
        existing = supabase.table("users").select("id").eq("expo_push_token", token).execute()
        if existing.data:
            return True  # Already saved
        
        supabase.table("users").insert({
            "expo_push_token": token
        }).execute()
        return True
    except Exception as e:
        print(f"[DB] Error saving token: {e}")
        return False


def get_all_tokens():
    """Get all push notification tokens."""
    try:
        result = supabase.table("users").select("expo_push_token").execute()
        return [row["expo_push_token"] for row in result.data if row.get("expo_push_token")]
    except Exception as e:
        print(f"[DB] Error fetching tokens: {e}")
        return []


def delete_token(token: str) -> bool:
    """Delete a push notification token."""
    try:
        supabase.table("users").delete().eq("expo_push_token", token).execute()
        return True
    except Exception as e:
        print(f"[DB] Error deleting token: {e}")
        return False