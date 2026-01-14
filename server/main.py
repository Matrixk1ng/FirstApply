"""
FirstApply API Server
=====================
FastAPI backend for the FirstApply job tracking application.

Endpoints:
- GET  /               Health check
- GET  /jobs           Get all jobs
- POST /register-token Register Expo Push Token
- GET  /trigger-scrape Run the scraper (for cron automation)
- POST /test-notification Test push notifications

Run locally:
    uvicorn main:app --reload --port 8000

Deploy to Render:
    Uses render.yaml configuration
"""

import re
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional

# Import our modules
from database import get_all_jobs, save_token
from scraper import scrape_jobs, send_test_notification

# Initialize FastAPI app
app = FastAPI(
    title="FirstApply API",
    description="Job tracking and notification service for internship hunters",
    version="1.0.0"
)

# CORS Middleware Configuration
# -----------------------------
# Allows the React Native app to make requests from any origin.
# In production, you might want to restrict this to specific domains.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins (mobile apps don't have a fixed origin)
    allow_credentials=True,
    allow_methods=["*"],  # Allow all HTTP methods
    allow_headers=["*"],  # Allow all headers
)


# =============================================================================
# REQUEST/RESPONSE MODELS
# =============================================================================

class TokenRequest(BaseModel):
    """Request body for token registration."""
    token: str


class TestNotificationRequest(BaseModel):
    """Request body for test notification (token is optional)."""
    token: Optional[str] = None


# =============================================================================
# API ENDPOINTS
# =============================================================================

@app.get("/")
async def health_check():
    """
    Health check endpoint.
    
    Returns basic API status. Used by:
    - Render health checks
    - cron-job.org to verify server is alive
    - Mobile app to check connectivity
    """
    return {
        "status": "ok",
        "app": "FirstApply API"
    }


@app.get("/jobs")
async def get_jobs():
    """
    Get all jobs from the database.
    
    Returns jobs ordered by created_at DESC (newest first).
    This is the main endpoint the mobile app calls to display the job feed.
    """
    jobs = get_all_jobs()
    return {
        "success": True,
        "count": len(jobs),
        "jobs": jobs
    }


@app.post("/register-token")
async def register_token(request: TokenRequest):
    """
    Register an Expo Push Token for notifications.
    
    Called by the mobile app on startup to register for push notifications.
    The token format should be: ExponentPushToken[xxxx]
    
    Validation:
    - Must match Expo token format
    - Stored with UPSERT to prevent duplicates
    """
    token = request.token
    
    # Validate Expo Push Token format
    # Format: ExponentPushToken[xxxxxx] where x is alphanumeric
    expo_token_pattern = r'^ExponentPushToken\[[a-zA-Z0-9_-]+\]$'
    
    if not re.match(expo_token_pattern, token):
        raise HTTPException(
            status_code=400,
            detail="Invalid token format. Expected: ExponentPushToken[xxx]"
        )
    
    # Save token to database
    success = save_token(token)
    
    if not success:
        raise HTTPException(
            status_code=500,
            detail="Failed to save token"
        )
    
    return {"success": True}


@app.get("/trigger-scrape")
async def trigger_scrape():
    """
    Trigger the job scraper manually.
    
    IMPORTANT: This endpoint serves TWO purposes on Render's free tier:
    
    1. SCRAPING: Fetches new jobs from We Work Remotely and sends notifications
    
    2. KEEP-ALIVE: Render's free tier spins down after 15 minutes of inactivity.
       By calling this endpoint every 15 minutes via cron-job.org, we:
       - Keep the server alive (wake it up if sleeping)
       - Regularly check for new jobs
    
    Automation Setup:
    1. Go to https://cron-job.org (free tier allows 5 jobs)
    2. Create job with URL: https://your-app.onrender.com/trigger-scrape
    3. Set schedule: Every 15 minutes
    4. This keeps your server awake AND checks for new jobs!
    
    Returns:
        {"success": true, "new_jobs_found": <count>}
    """
    new_jobs = scrape_jobs()
    
    return {
        "success": True,
        "new_jobs_found": new_jobs
    }


@app.post("/test-notification")
async def test_notification(request: TestNotificationRequest = None):
    """
    Send a test push notification.
    
    Useful for:
    - Verifying push notifications are working
    - Testing a specific device
    - Debugging notification issues
    
    If token is provided, sends only to that device.
    If no token, sends to ALL registered devices.
    """
    # Handle both with and without request body
    token = request.token if request else None
    
    sent_count = send_test_notification(token)
    
    return {
        "success": True,
        "sent_to": sent_count
    }


# =============================================================================
# LOCAL DEVELOPMENT
# =============================================================================

if __name__ == "__main__":
    import uvicorn
    # Run with: python main.py
    # Or: uvicorn main:app --reload --port 8000
    uvicorn.run(app, host="0.0.0.0", port=8000)
