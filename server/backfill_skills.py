"""
Backfill Skills Script
======================
Run this once to extract and save skills/tags for all existing jobs.
"""

from database import get_all_jobs, update_job_skills
from skills_extractor import extract_skills, extract_tags

def backfill_all_jobs():
    """Extract skills and tags for all jobs in database."""
    print("Fetching all jobs...")
    jobs = get_all_jobs()
    print(f"Found {len(jobs)} jobs to process")
    
    updated = 0
    errors = 0
    
    for i, job in enumerate(jobs):
        try:
            job_id = job["id"]
            title = job.get("title", "")
            description = job.get("description", "")
            
            # Extract skills and tags
            skills = extract_skills(description)
            tags = extract_tags(title, description)
            
            # Update database
            if update_job_skills(job_id, skills, tags):
                updated += 1
                if skills or tags:
                    print(f"  [{i+1}/{len(jobs)}] {title[:50]}... -> {len(skills)} skills, {len(tags)} tags")
            else:
                errors += 1
                
        except Exception as e:
            print(f"  Error processing job {job.get('id')}: {e}")
            errors += 1
    
    print(f"\nComplete! Updated: {updated}, Errors: {errors}")
    return updated, errors


def preview_extraction(limit: int = 5):
    """Preview skill extraction without saving to database."""
    print("Preview mode - not saving to database\n")
    jobs = get_all_jobs()[:limit]
    
    for job in jobs:
        title = job.get("title", "")
        description = job.get("description", "")
        
        skills = extract_skills(description)
        tags = extract_tags(title, description)
        
        print(f"Title: {title}")
        print(f"Skills: {skills}")
        print(f"Tags: {tags}")
        print("-" * 50)


if __name__ == "__main__":
    import sys
    
    if len(sys.argv) > 1 and sys.argv[1] == "--preview":
        preview_extraction()
    else:
        print("=" * 60)
        print("Skills Backfill Script")
        print("=" * 60)
        print("\nThis will extract skills and tags for ALL jobs in the database.")
        confirm = input("Continue? (y/n): ")
        
        if confirm.lower() == "y":
            backfill_all_jobs()
        else:
            print("Cancelled.")