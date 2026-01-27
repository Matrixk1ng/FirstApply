/**
 * Feed Screen
 * ============
 * Main job feed with category, source, and skill filters.
 * Displays skills/tags on job cards.
 */

import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  TextInput,
} from "react-native";
import { useRouter } from "expo-router";
import { useUserJobs } from "../../lib/useUserJobs";
import { SafeAreaView } from "react-native-safe-area-context";

const API_URL = process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:8000";

// Strip HTML tags for display (safety net)
const stripHtml = (text) => {
  if (!text) return "";
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
};

// Category filters
const CATEGORIES = [
  { key: "all", label: "All" },
  { key: "software", label: "Software" },
  { key: "data", label: "Data" },
  { key: "product", label: "Product" },
  { key: "design", label: "Design" },
  { key: "marketing", label: "Marketing" },
  { key: "finance", label: "Finance" },
];

// Source filters
const SOURCES = [
  { key: "all", label: "All Sources" },
  { key: "greenhouse", label: "Greenhouse" },
  { key: "lever", label: "Lever" },
  { key: "ashby", label: "Ashby" },
  { key: "linkedin", label: "LinkedIn" },
];

// Tag filters (matches backend tags)
const TAG_FILTERS = [
  { key: "all", label: "All Tags" },
  { key: "AI/ML", label: "AI/ML" },
  { key: "Frontend", label: "Frontend" },
  { key: "Backend", label: "Backend" },
  { key: "Full Stack", label: "Full Stack" },
  { key: "Data", label: "Data" },
  { key: "Mobile", label: "Mobile" },
  { key: "DevOps", label: "DevOps" },
  { key: "Security", label: "Security" },
];

export default function FeedScreen() {
  const router = useRouter();
  const { appliedUrls, dismissedUrls } = useUserJobs();

  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedSource, setSelectedSource] = useState("all");
  const [selectedTag, setSelectedTag] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showTagFilter, setShowTagFilter] = useState(false);

  // Fetch jobs from API
  const fetchJobs = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/jobs`);
      const data = await response.json();

      // Sort by posted_date descending
      const sortedJobs = [...(data.jobs || [])].sort(
        (a, b) => new Date(b.posted_date) - new Date(a.posted_date)
      );

      setJobs(sortedJobs);
    } catch (error) {
      console.error("[Feed] Error fetching jobs:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchJobs();
  }, [fetchJobs]);

  // Filter jobs by category, source, tag, search, and hide applied/dismissed
  const filteredJobs = jobs.filter((job) => {
    // Hide applied and dismissed jobs
    if (appliedUrls.has(job.url) || dismissedUrls.has(job.url)) {
      return false;
    }

    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const searchText = `${job.title} ${job.company} ${job.skills?.join(" ") || ""}`.toLowerCase();
      if (!searchText.includes(query)) {
        return false;
      }
    }

    // Source filter
    if (selectedSource !== "all") {
      const jobSource = (job.source || "").toLowerCase();
      if (jobSource !== selectedSource) {
        return false;
      }
    }

    // Tag filter
    if (selectedTag !== "all") {
      const jobTags = job.tags || [];
      if (!jobTags.includes(selectedTag)) {
        return false;
      }
    }

    // Category filter
    if (selectedCategory === "all") return true;

    const title = job.title.toLowerCase();
    const company = job.company.toLowerCase();
    const searchText = `${title} ${company}`;

    switch (selectedCategory) {
      case "software":
        return (
          searchText.includes("software") ||
          searchText.includes("engineer") ||
          searchText.includes("developer") ||
          searchText.includes("frontend") ||
          searchText.includes("backend") ||
          searchText.includes("fullstack") ||
          searchText.includes("full stack") ||
          searchText.includes("mobile") ||
          searchText.includes("ios") ||
          searchText.includes("android")
        );
      case "data":
        return (
          searchText.includes("data") ||
          searchText.includes("analytics") ||
          searchText.includes("machine learning") ||
          searchText.includes("ml ") ||
          searchText.includes("ai ")
        );
      case "product":
        return (
          searchText.includes("product") ||
          searchText.includes("pm ") ||
          searchText.includes("program")
        );
      case "design":
        return (
          searchText.includes("design") ||
          searchText.includes("ux") ||
          searchText.includes("ui")
        );
      case "marketing":
        return (
          searchText.includes("marketing") ||
          searchText.includes("growth") ||
          searchText.includes("content")
        );
      case "finance":
        return (
          searchText.includes("finance") ||
          searchText.includes("accounting") ||
          searchText.includes("analyst")
        );
      default:
        return true;
    }
  });

  // Navigate to job detail
  const handleJobPress = (job) => {
    router.push({
      pathname: "/job/[id]",
      params: {
        id: job.id,
        title: job.title,
        company: job.company,
        url: job.url,
        posted_date: job.posted_date,
        description: job.description || "",
        location: job.location || "",
        salary: job.salary || "",
        skills: JSON.stringify(job.skills || []),
        tags: JSON.stringify(job.tags || []),
      },
    });
  };

  // Render skill tag
  const renderSkillTag = (skill, index) => (
    <View key={index} style={styles.skillTag}>
      <Text style={styles.skillTagText}>{skill}</Text>
    </View>
  );

  // Render category tag
  const renderCategoryTag = (tag, index) => (
    <View key={index} style={styles.categoryTag}>
      <Text style={styles.categoryTagText}>{tag}</Text>
    </View>
  );

  // Render job card
  const renderJob = ({ item }) => (
    <TouchableOpacity
      style={styles.jobCard}
      onPress={() => handleJobPress(item)}
      activeOpacity={0.7}
    >
      <View style={styles.jobHeader}>
        <Text style={styles.jobTitle} numberOfLines={2}>
          {item.title}
        </Text>
        {item.salary ? (
          <View style={styles.salaryBadge}>
            <Text style={styles.salaryText}>💰</Text>
          </View>
        ) : null}
      </View>
      
      <Text style={styles.jobCompany}>{item.company}</Text>
      
      {/* Tags */}
      {item.tags && item.tags.length > 0 && (
        <View style={styles.tagsContainer}>
          {item.tags.slice(0, 3).map((tag, index) => renderCategoryTag(tag, index))}
        </View>
      )}
      
      <View style={styles.jobMeta}>
        {item.location ? (
          <Text style={styles.jobLocation} numberOfLines={1}>📍 {item.location}</Text>
        ) : null}
        <Text style={styles.jobDate}>{item.posted_date}</Text>
      </View>
      
      {/* Skills */}
      {item.skills && item.skills.length > 0 && (
        <View style={styles.skillsContainer}>
          {item.skills.slice(0, 5).map((skill, index) => renderSkillTag(skill, index))}
          {item.skills.length > 5 && (
            <View style={styles.moreSkillsTag}>
              <Text style={styles.moreSkillsText}>+{item.skills.length - 5}</Text>
            </View>
          )}
        </View>
      )}
      
      {item.description && !item.skills?.length ? (
        <Text style={styles.jobPreview} numberOfLines={2}>
          {stripHtml(item.description)}
        </Text>
      ) : null}
    </TouchableOpacity>
  );

  // Render category filter
  const renderCategory = ({ item }) => (
    <TouchableOpacity
      style={[
        styles.categoryButton,
        selectedCategory === item.key && styles.categoryButtonActive,
      ]}
      onPress={() => setSelectedCategory(item.key)}
    >
      <Text
        style={[
          styles.categoryText,
          selectedCategory === item.key && styles.categoryTextActive,
        ]}
      >
        {item.label}
      </Text>
    </TouchableOpacity>
  );

  // Render source filter
  const renderSource = ({ item }) => (
    <TouchableOpacity
      style={[
        styles.sourceButton,
        selectedSource === item.key && styles.sourceButtonActive,
      ]}
      onPress={() => setSelectedSource(item.key)}
    >
      <Text
        style={[
          styles.sourceText,
          selectedSource === item.key && styles.sourceTextActive,
        ]}
      >
        {item.label}
      </Text>
    </TouchableOpacity>
  );

  // Render tag filter
  const renderTagFilter = ({ item }) => (
    <TouchableOpacity
      style={[
        styles.tagFilterButton,
        selectedTag === item.key && styles.tagFilterButtonActive,
      ]}
      onPress={() => setSelectedTag(item.key)}
    >
      <Text
        style={[
          styles.tagFilterText,
          selectedTag === item.key && styles.tagFilterTextActive,
        ]}
      >
        {item.label}
      </Text>
    </TouchableOpacity>
  );

  // Header component
  const renderHeader = () => (
    <View style={styles.headerContainer}>
      {/* Search bar */}
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search jobs, skills, companies..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholderTextColor="#999"
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery("")} style={styles.clearButton}>
            <Text style={styles.clearButtonText}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Category filters */}
      <FlatList
        horizontal
        data={CATEGORIES}
        renderItem={renderCategory}
        keyExtractor={(item) => item.key}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryList}
      />

      {/* Source filters */}
      <FlatList
        horizontal
        data={SOURCES}
        renderItem={renderSource}
        keyExtractor={(item) => item.key}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.sourceList}
      />

      {/* Tag filter toggle */}
      <TouchableOpacity 
        style={styles.tagFilterToggle}
        onPress={() => setShowTagFilter(!showTagFilter)}
      >
        <Text style={styles.tagFilterToggleText}>
          {showTagFilter ? "▼ Filter by Tag" : "▶ Filter by Tag"}
          {selectedTag !== "all" ? ` (${selectedTag})` : ""}
        </Text>
      </TouchableOpacity>

      {/* Tag filters (collapsible) */}
      {showTagFilter && (
        <FlatList
          horizontal
          data={TAG_FILTERS}
          renderItem={renderTagFilter}
          keyExtractor={(item) => item.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tagFilterList}
        />
      )}

      {/* Results count */}
      <Text style={styles.resultsCount}>
        {filteredJobs.length} internship{filteredJobs.length !== 1 ? "s" : ""}{" "}
        found
      </Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#1a1a2e" />
        <Text style={styles.loadingText}>Loading jobs...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <FlatList
        data={filteredJobs}
        renderItem={renderJob}
        keyExtractor={(item) => item.url}
        ListHeaderComponent={renderHeader()}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={["#1a1a2e"]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🔍</Text>
            <Text style={styles.emptyText}>No internships found</Text>
            <Text style={styles.emptySubtext}>
              Try a different filter or pull to refresh
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f5f5f5",
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: "#666",
  },
  headerContainer: {
    paddingBottom: 8,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
    color: "#333",
  },
  clearButton: {
    padding: 8,
  },
  clearButtonText: {
    fontSize: 16,
    color: "#999",
  },
  categoryList: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  categoryButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#fff",
    marginRight: 8,
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  categoryButtonActive: {
    backgroundColor: "#1a1a2e",
    borderColor: "#1a1a2e",
  },
  categoryText: {
    fontSize: 14,
    color: "#666",
    fontWeight: "500",
  },
  categoryTextActive: {
    color: "#fff",
  },
  sourceList: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  sourceButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#f0f0f0",
    marginRight: 8,
  },
  sourceButtonActive: {
    backgroundColor: "#4a90d9",
  },
  sourceText: {
    fontSize: 12,
    color: "#666",
    fontWeight: "500",
  },
  sourceTextActive: {
    color: "#fff",
  },
  tagFilterToggle: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  tagFilterToggleText: {
    fontSize: 13,
    color: "#666",
    fontWeight: "500",
  },
  tagFilterList: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  tagFilterButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#e8f5e9",
    marginRight: 8,
  },
  tagFilterButtonActive: {
    backgroundColor: "#4caf50",
  },
  tagFilterText: {
    fontSize: 12,
    color: "#2e7d32",
    fontWeight: "500",
  },
  tagFilterTextActive: {
    color: "#fff",
  },
  resultsCount: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    fontSize: 14,
    color: "#666",
  },
  listContent: {
    paddingBottom: 20,
  },
  jobCard: {
    backgroundColor: "#fff",
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 16,
    borderRadius: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  jobHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  jobTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1a1a2e",
    flex: 1,
    marginRight: 8,
  },
  salaryBadge: {
    backgroundColor: "#e8f5e9",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  salaryText: {
    fontSize: 12,
  },
  jobCompany: {
    fontSize: 14,
    color: "#4a4a4a",
    marginTop: 4,
  },
  tagsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 8,
    gap: 6,
  },
  categoryTag: {
    backgroundColor: "#e3f2fd",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  categoryTagText: {
    fontSize: 11,
    color: "#1565c0",
    fontWeight: "600",
  },
  jobMeta: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 8,
  },
  jobLocation: {
    fontSize: 13,
    color: "#666",
    flex: 1,
    marginRight: 8,
  },
  jobDate: {
    fontSize: 13,
    color: "#999",
  },
  skillsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 10,
    gap: 6,
  },
  skillTag: {
    backgroundColor: "#f3e5f5",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  skillTagText: {
    fontSize: 11,
    color: "#7b1fa2",
    fontWeight: "500",
  },
  moreSkillsTag: {
    backgroundColor: "#eeeeee",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  moreSkillsText: {
    fontSize: 11,
    color: "#666",
    fontWeight: "500",
  },
  jobPreview: {
    fontSize: 13,
    color: "#666",
    marginTop: 8,
    lineHeight: 18,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingTop: 60,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: "600",
    color: "#333",
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: "#666",
  },
});