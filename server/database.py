"""
FirstApply Database Module
==========================
Handles all Supabase database operations for jobs and user tokens.

Supabase Setup Instructions:
1. Go to https://app.supabase.com and create a project
2. In SQL Editor, run the CREATE TABLE commands from README.md
3. Get credentials from Settings → API
4. Add to your .env file
"""

import os
from dotenv import load_dotenv
from supabase import create_client, Client

# Load environment variables from .env file
load_dotenv()

# Initialize Supabase client
# These values come from your Supabase project dashboard
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

# Validate that credentials are set
if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError(
        "Missing Supabase credentials! "
        "Set SUPABASE_URL and SUPABASE_KEY in your .env file. "
        "Get these from: https://app.supabase.com → Project → Settings → API"
    )

# Create the Supabase client instance
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)


# =============================================================================
# JOB FUNCTIONS
# =============================================================================

def job_exists(url: str) -> bool:
    """
    Check if a job URL already exists in the database.
    
    Used to prevent duplicate job entries when scraping.
    The 'url' column has a UNIQUE constraint, so we check before inserting.
    
    Args:
        url: The job posting URL to check
        
    Returns:
        True if job exists, False otherwise
    """
    try:
        response = supabase.table("jobs").select("id").eq("url", url).execute()
        return len(response.data) > 0
    except Exception as e:
        print(f"[Database] Error checking job existence: {e}")
        return False


def insert_job(title: str, company: str, url: str, posted_date: str = None) -> bool:
    """
    Insert a new job into the database.
    
    Args:
        title: Job title
        company: Company name
        url: Job posting URL (must be unique)
        posted_date: When the job was posted (optional)
        
    Returns:
        True if inserted successfully, False otherwise
    """
    try:
        job_data = {
            "title": title,
            "company": company,
            "url": url,
            "posted_date": posted_date
        }
        supabase.table("jobs").insert(job_data).execute()
        print(f"[Database] Inserted job: {title} at {company}")
        return True
    except Exception as e:
        print(f"[Database] Error inserting job: {e}")
        return False


def get_all_jobs() -> list:
    """
    Retrieve all jobs from the database, newest first.
    
    Returns:
        List of job dictionaries, ordered by created_at DESC
    """
    try:
        response = supabase.table("jobs").select("*").order("created_at", desc=True).execute()
        return response.data
    except Exception as e:
        print(f"[Database] Error fetching jobs: {e}")
        return []


# =============================================================================
# USER TOKEN FUNCTIONS
# =============================================================================

def save_token(token: str) -> bool:
    """
    Save an Expo Push Token to the database.
    
    Uses UPSERT to prevent duplicates - if token exists, it's updated.
    This is called when the mobile app registers for push notifications.
    
    Args:
        token: Expo Push Token (format: ExponentPushToken[xxx])
        
    Returns:
        True if saved successfully, False otherwise
    """
    try:
        # Upsert: Insert if not exists, update if exists
        # on_conflict="expo_push_token" requires the column to have a UNIQUE constraint
        supabase.table("users").upsert(
            {"expo_push_token": token},
            on_conflict="expo_push_token"
        ).execute()
        print(f"[Database] Saved token: {token[:30]}...")
        return True
    except Exception as e:
        print(f"[Database] Error saving token: {e}")
        return False


def get_all_tokens() -> list:
    """
    Get all registered Expo Push Tokens.
    
    Used when sending notifications to all users.
    
    Returns:
        List of token strings
    """
    try:
        response = supabase.table("users").select("expo_push_token").execute()
        return [user["expo_push_token"] for user in response.data]
    except Exception as e:
        print(f"[Database] Error fetching tokens: {e}")
        return []


def delete_token(token: str) -> bool:
    """
    Remove an invalid/expired token from the database.
    
    Called when Expo Push API returns "DeviceNotRegistered" error.
    This keeps our database clean of stale tokens.
    
    Args:
        token: The invalid Expo Push Token to remove
        
    Returns:
        True if deleted successfully, False otherwise
    """
    try:
        supabase.table("users").delete().eq("expo_push_token", token).execute()
        print(f"[Database] Deleted invalid token: {token[:30]}...")
        return True
    except Exception as e:
        print(f"[Database] Error deleting token: {e}")
        return False
