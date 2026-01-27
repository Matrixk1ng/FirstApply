# skills_extractor.py

SKILLS = {
    "languages": ["python", "java", "javascript", "typescript", "c++", "c#", "go", "rust", "ruby", "swift", "kotlin"],
    "frontend": ["react", "vue", "angular", "html", "css", "tailwind", "next.js", "svelte"],
    "backend": ["node.js", "django", "flask", "fastapi", "spring", "express", "rails"],
    "data": ["sql", "postgresql", "mongodb", "redis", "elasticsearch", "kafka"],
    "cloud": ["aws", "gcp", "azure", "docker", "kubernetes", "terraform"],
    "ml": ["machine learning", "deep learning", "pytorch", "tensorflow", "nlp", "computer vision"],
    "tools": ["git", "linux", "ci/cd", "jenkins", "github actions"],
}

ALL_SKILLS = []
for category in SKILLS.values():
    ALL_SKILLS.extend(category)

def extract_skills(description: str) -> list[str]:
    """Extract skills from job description."""
    if not description:
        return []
    
    description_lower = description.lower()
    found_skills = []
    
    for skill in ALL_SKILLS:
        if skill.lower() in description_lower:
            found_skills.append(skill)
    
    return list(set(found_skills))

def extract_tags(title: str, description: str) -> list[str]:
    """Extract category tags from job."""
    tags = []
    text = f"{title} {description}".lower()
    
    if any(word in text for word in ["ai", "ml", "machine learning", "deep learning"]):
        tags.append("AI/ML")
    if any(word in text for word in ["frontend", "front-end", "react", "vue", "ui"]):
        tags.append("Frontend")
    if any(word in text for word in ["backend", "back-end", "api", "server"]):
        tags.append("Backend")
    if any(word in text for word in ["data", "analytics", "sql", "database"]):
        tags.append("Data")
    if any(word in text for word in ["mobile", "ios", "android", "react native"]):
        tags.append("Mobile")
    if any(word in text for word in ["devops", "infrastructure", "cloud", "kubernetes"]):
        tags.append("DevOps")
    if any(word in text for word in ["security", "cybersecurity", "infosec"]):
        tags.append("Security")
    
    return tags