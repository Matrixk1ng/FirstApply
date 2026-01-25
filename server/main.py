"""
FirstApply API Server
=====================
FastAPI backend for the FirstApply job tracking app.
"""

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import Optional
import traceback
import os

from scraper import scrape_jobs, send_test_notification
from database import get_all_jobs, save_token, get_job_by_id
from rate_limit import check_rate_limit, cleanup_old_entries

app = FastAPI(
    title="FirstApply API",
    description="Job scraping and tracking API",
    version="1.0.0"
)

# CORS - allow mobile app to connect
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =============================================================================
# MODELS
# =============================================================================

class TokenRequest(BaseModel):
    token: str


class ErrorResponse(BaseModel):
    error: str
    message: str
    details: Optional[str] = None


# =============================================================================
# ERROR HANDLING
# =============================================================================

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Catch all unhandled exceptions and return a clean error response."""
    error_id = id(exc)
    print(f"[Error {error_id}] Unhandled exception: {exc}")
    print(traceback.format_exc())
    
    return JSONResponse(
        status_code=500,
        content={
            "error": "Internal server error",
            "message": "Something went wrong. Please try again later.",
            "error_id": str(error_id),
        }
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    """Handle HTTP exceptions with consistent format."""
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": exc.detail if isinstance(exc.detail, str) else exc.detail.get('error', 'Error'),
            "message": exc.detail if isinstance(exc.detail, str) else exc.detail.get('message', str(exc.detail)),
        },
        headers=getattr(exc, 'headers', None)
    )


# =============================================================================
# ENDPOINTS
# =============================================================================

@app.get("/")
async def root():
    """Health check endpoint."""
    return {
        "status": "ok",
        "message": "FirstApply API is running",
        "version": "1.0.0"
    }


@app.get("/health")
async def health_check():
    """Detailed health check."""
    return {
        "status": "healthy",
        "database": "connected",  # Could add actual DB check here
        "version": "1.0.0"
    }


@app.get("/jobs")
async def get_jobs(request: Request):
    """
    Get all jobs from the database.
    Rate limit: 60 requests per minute.
    """
    check_rate_limit(request, 'default')
    
    try:
        jobs = get_all_jobs()
        return {
            "success": True,
            "jobs": jobs,
            "count": len(jobs)
        }
    except Exception as e:
        print(f"[/jobs] Error: {e}")
        raise HTTPException(
            status_code=500,
            detail={"error": "Database error", "message": "Failed to fetch jobs"}
        )


@app.get("/jobs/{job_id}")
async def get_job(job_id: int, request: Request):
    """
    Get a single job by ID.
    Rate limit: 60 requests per minute.
    """
    check_rate_limit(request, 'default')
    
    try:
        job = get_job_by_id(job_id)
        if not job:
            raise HTTPException(
                status_code=404,
                detail={"error": "Not found", "message": f"Job {job_id} not found"}
            )
        return {"success": True, "job": job}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[/jobs/{job_id}] Error: {e}")
        raise HTTPException(
            status_code=500,
            detail={"error": "Database error", "message": "Failed to fetch job"}
        )


@app.post("/register-token")
async def register_token(data: TokenRequest, request: Request):
    """
    Register a push notification token.
    Rate limit: 10 requests per minute.
    """
    check_rate_limit(request, 'register_token')
    
    if not data.token:
        raise HTTPException(
            status_code=400,
            detail={"error": "Invalid request", "message": "Token is required"}
        )
    
    if not data.token.startswith("ExponentPushToken"):
        raise HTTPException(
            status_code=400,
            detail={"error": "Invalid token", "message": "Invalid push token format"}
        )
    
    try:
        success = save_token(data.token)
        if success:
            return {"success": True, "message": "Token registered"}
        else:
            raise HTTPException(
                status_code=500,
                detail={"error": "Database error", "message": "Failed to save token"}
            )
    except HTTPException:
        raise
    except Exception as e:
        print(f"[/register-token] Error: {e}")
        raise HTTPException(
            status_code=500,
            detail={"error": "Server error", "message": "Failed to register token"}
        )


@app.get("/trigger-scrape")
async def trigger_scrape(request: Request, key: str = ""):
    """
    Manually trigger job scraping.
    Rate limit: 5 requests per 5 minutes.
    """
    check_rate_limit(request, 'scrape')
    server_secret = os.getenv("SCRAPER_SECRET")
    
    # --- DEBUGGING PRINTS (Remove after fixing) ---
    print(f"DEBUG: Received key: '{key}'")
    print(f"DEBUG: Server expects: '{server_secret}'")

    if key != server_secret:
        raise HTTPException(status_code=403, detail="Unauthorized")
    try:
        
        new_jobs_count = scrape_jobs()
        return {
            "success": True,
            "message": f"Scraping complete",
            "new_jobs": new_jobs_count
        }
    except Exception as e:
        print(f"[/trigger-scrape] Error: {e}")
        print(traceback.format_exc())
        raise HTTPException(
            status_code=500,
            detail={"error": "Scraping error", "message": "Failed to complete scraping"}
        )


@app.post("/test-notification")
async def test_notification(request: Request, data: Optional[TokenRequest] = None):
    """
    Send a test push notification.
    Rate limit: 10 requests per minute.
    """
    check_rate_limit(request, 'default')
    
    try:
        token = data.token if data else None
        count = send_test_notification(token)
        return {
            "success": True,
            "message": f"Sent {count} test notification(s)"
        }
    except Exception as e:
        print(f"[/test-notification] Error: {e}")
        raise HTTPException(
            status_code=500,
            detail={"error": "Notification error", "message": "Failed to send notification"}
        )


# =============================================================================
# STARTUP / SHUTDOWN
# =============================================================================

@app.on_event("startup")
async def startup_event():
    """Run on server startup."""
    print("[Server] FirstApply API starting up...")
    # Could add: DB connection check, initial scrape, etc.


@app.on_event("shutdown")
async def shutdown_event():
    """Run on server shutdown."""
    print("[Server] FirstApply API shutting down...")
    cleanup_old_entries()


# =============================================================================
# RUN
# =============================================================================

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)