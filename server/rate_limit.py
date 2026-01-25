"""
Rate Limiting for FirstApply API
=================================
Simple in-memory rate limiting to prevent abuse.
For production with multiple instances, use Redis instead.
"""

import time
from collections import defaultdict
from functools import wraps
from fastapi import HTTPException, Request

# Store request timestamps per IP
request_history = defaultdict(list)

# Configuration
RATE_LIMITS = {
    'default': {'requests': 60, 'window': 60},      # 60 requests per minute
    'scrape': {'requests': 5, 'window': 300},       # 5 scrape triggers per 5 minutes
    'auth': {'requests': 10, 'window': 60},         # 10 auth attempts per minute
    'register_token': {'requests': 10, 'window': 60}, # 10 token registrations per minute
}


def get_client_ip(request: Request) -> str:
    """Get client IP address from request."""
    # Check for forwarded IP (if behind proxy/load balancer)
    forwarded = request.headers.get('x-forwarded-for')
    if forwarded:
        return forwarded.split(',')[0].strip()
    
    # Direct connection
    if request.client:
        return request.client.host
    
    return 'unknown'


def is_rate_limited(ip: str, limit_type: str = 'default') -> tuple[bool, int]:
    """
    Check if an IP is rate limited.
    
    Returns:
        (is_limited, retry_after_seconds)
    """
    config = RATE_LIMITS.get(limit_type, RATE_LIMITS['default'])
    max_requests = config['requests']
    window_seconds = config['window']
    
    current_time = time.time()
    window_start = current_time - window_seconds
    
    # Clean old entries and get current window requests
    key = f"{ip}:{limit_type}"
    request_history[key] = [t for t in request_history[key] if t > window_start]
    
    if len(request_history[key]) >= max_requests:
        # Calculate retry-after
        oldest_in_window = min(request_history[key])
        retry_after = int(oldest_in_window + window_seconds - current_time) + 1
        return True, retry_after
    
    # Record this request
    request_history[key].append(current_time)
    return False, 0


def rate_limit(limit_type: str = 'default'):
    """
    Decorator for rate limiting FastAPI endpoints.
    
    Usage:
        @app.get("/endpoint")
        @rate_limit('default')
        async def my_endpoint(request: Request):
            ...
    """
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, request: Request = None, **kwargs):
            # Try to get request from args if not in kwargs
            if request is None:
                for arg in args:
                    if isinstance(arg, Request):
                        request = arg
                        break
            
            if request is None:
                # Can't rate limit without request, proceed anyway
                return await func(*args, **kwargs)
            
            ip = get_client_ip(request)
            is_limited, retry_after = is_rate_limited(ip, limit_type)
            
            if is_limited:
                raise HTTPException(
                    status_code=429,
                    detail={
                        'error': 'Too many requests',
                        'retry_after': retry_after,
                        'message': f'Rate limit exceeded. Try again in {retry_after} seconds.'
                    },
                    headers={'Retry-After': str(retry_after)}
                )
            
            return await func(*args, request=request, **kwargs)
        
        return wrapper
    return decorator


def check_rate_limit(request: Request, limit_type: str = 'default'):
    """
    Function-based rate limit check for use inside endpoint.
    
    Usage:
        @app.get("/endpoint")
        async def my_endpoint(request: Request):
            check_rate_limit(request, 'scrape')
            ...
    """
    ip = get_client_ip(request)
    is_limited, retry_after = is_rate_limited(ip, limit_type)
    
    if is_limited:
        raise HTTPException(
            status_code=429,
            detail={
                'error': 'Too many requests',
                'retry_after': retry_after,
                'message': f'Rate limit exceeded. Try again in {retry_after} seconds.'
            },
            headers={'Retry-After': str(retry_after)}
        )


def cleanup_old_entries(max_age_seconds: int = 3600):
    """Remove entries older than max_age to prevent memory bloat."""
    current_time = time.time()
    cutoff = current_time - max_age_seconds
    
    keys_to_remove = []
    for key, timestamps in request_history.items():
        request_history[key] = [t for t in timestamps if t > cutoff]
        if not request_history[key]:
            keys_to_remove.append(key)
    
    for key in keys_to_remove:
        del request_history[key]