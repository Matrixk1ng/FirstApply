/**
 * FirstApply Job Feed Screen
 * ==========================
 * Main screen displaying job listings in a Twitter/X-style card layout.
 *
 * Features:
 * - FlatList with pull-to-refresh
 * - Loading and error states
 * - Tap to open job URL in browser
 */

import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  Linking,
  ActivityIndicator,
  ScrollView,
} from "react-native";

// API URL from environment variable
const API_URL = process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:8000";

// Filter options
const FILTER_OPTIONS = [
  { key: "all", label: "All" },
  { key: "software", label: "Software" },
  { key: "data", label: "Data" },
  { key: "product", label: "Product" },
  { key: "design", label: "Design" },
  { key: "marketing", label: "Marketing" },
  { key: "finance", label: "Finance" },
];
/**
 * Job Card Component
 * Twitter/X-style card design with subtle shadow and rounded corners
 */
function JobCard({ job, onPress }) {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.7}>
      {/* Job Title */}
      <Text style={styles.title} numberOfLines={2}>
        {job.title}
      </Text>

      {/* Company Name */}
      <Text style={styles.company} numberOfLines={1}>
        {job.company}
      </Text>

      {/* Posted Date */}
      {job.posted_date && <Text style={styles.date}>{job.posted_date}</Text>}

      {/* Time since added to our system */}
      <Text style={styles.timestamp}>{formatTimestamp(job.created_at)}</Text>
    </TouchableOpacity>
  );
}
// Add a FilterBar component:
function FilterBar({ activeFilter, onFilterChange }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.filterBar}
      contentContainerStyle={styles.filterBarContent}
    >
      {FILTER_OPTIONS.map((filter) => (
        <TouchableOpacity
          key={filter.key}
          style={[
            styles.filterChip,
            activeFilter === filter.key && styles.filterChipActive,
          ]}
          onPress={() => onFilterChange(filter.key)}
        >
          <Text
            style={[
              styles.filterChipText,
              activeFilter === filter.key && styles.filterChipTextActive,
            ]}
          >
            {filter.label}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}
/**
 * Format timestamp to human-readable relative time
 */
function formatTimestamp(timestamp) {
  if (!timestamp) return "";

  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString();
}

/**
 * Empty State Component
 */
function EmptyState() {
  return (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyIcon}>📭</Text>
      <Text style={styles.emptyTitle}>No internships yet</Text>
      <Text style={styles.emptySubtitle}>
        Check back soon! New jobs are scraped every 15 minutes.
      </Text>
    </View>
  );
}

/**
 * Error State Component
 */
function ErrorState({ onRetry }) {
  return (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyIcon}>⚠️</Text>
      <Text style={styles.emptyTitle}>Failed to load jobs</Text>
      <Text style={styles.emptySubtitle}>
        Pull down to refresh or check your connection.
      </Text>
      <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
        <Text style={styles.retryButtonText}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
}

/**
 * Main Feed Screen
 */
export default function FeedScreen() {
  // State management
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [activeFilter, setActiveFilter] = useState("all");

  /**
   * Fetch jobs from the API
   */
  const fetchJobs = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(false);

    try {
      console.log("[API] Fetching jobs from:", `${API_URL}/jobs`);

      const response = await fetch(`${API_URL}/jobs`);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      if (data.success && data.jobs) {
        setJobs(data.jobs);
        console.log("[API] Loaded", data.jobs.length, "jobs");
      } else {
        setJobs([]);
      }
    } catch (err) {
      console.error("[API] Error fetching jobs:", err);
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Fetch jobs on mount
  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  /**
   * Handle pull-to-refresh
   */
  const handleRefresh = useCallback(() => {
    fetchJobs(true);
  }, [fetchJobs]);

  /**
   * Open job URL in default browser
   */
  const handleJobPress = useCallback((job) => {
    if (job.url) {
      Linking.openURL(job.url).catch((err) => {
        console.error("[Browser] Failed to open URL:", err);
      });
    }
  }, []);

  /**
   * Render a single job card
   */
  const renderJob = useCallback(
    ({ item }) => <JobCard job={item} onPress={() => handleJobPress(item)} />,
    [handleJobPress]
  );

  /**
   * Key extractor for FlatList
   */
  const keyExtractor = useCallback(
    (item) => item.id?.toString() || item.url,
    []
  );

  // Filter jobs based on active filter
  const filteredJobs =
    activeFilter === "all"
      ? jobs
      : jobs.filter((job) => job.title.toLowerCase().includes(activeFilter));
  // Loading state
  if (loading && !refreshing) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#1a1a2e" />
        <Text style={styles.loadingText}>Loading internships...</Text>
      </View>
    );
  }

  // Error state (only show if no jobs loaded)
  if (error && jobs.length === 0) {
    return <ErrorState onRetry={() => fetchJobs()} />;
  }

  return (
    <View style={styles.container}>
      <FilterBar activeFilter={activeFilter} onFilterChange={setActiveFilter} />
      <FlatList
        data={filteredJobs}
        renderItem={renderJob}
        keyExtractor={keyExtractor}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        // Pull-to-refresh
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={["#1a1a2e"]} // Android spinner color
            tintColor="#1a1a2e" // iOS spinner color
          />
        }
        // Empty state
        ListEmptyComponent={<EmptyState />}
        // Header with job count
        ListHeaderComponent={
          jobs.length > 0 ? (
            <View style={styles.header}>
              <Text style={styles.headerText}>
                {filteredJobs.length} internship
                {filteredJobs.length !== 1 ? "s" : ""} found
              </Text>
            </View>
          ) : null
        }
      />
    </View>
  );
}

/**
 * Styles
 *
 * Design inspired by Twitter/X feed with:
 * - Clean white cards with subtle shadows
 * - Consistent spacing and typography
 * - Dark navy accent color (#1a1a2e)
 */
const styles = StyleSheet.create({
  // Main container
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },

  // FlatList content
  listContent: {
    paddingVertical: 8,
    paddingHorizontal: 8,
    flexGrow: 1,
  },

  // Header showing job count
  header: {
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  headerText: {
    fontSize: 14,
    color: "#666",
    fontWeight: "500",
  },

  // Job Card Styles (Twitter/X inspired)
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 8,
    marginVertical: 6,

    // Subtle shadow
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,

    // Border
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  title: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#000000",
    marginBottom: 4,
    lineHeight: 24,
  },
  company: {
    fontSize: 16,
    color: "#333333",
    marginBottom: 8,
  },
  date: {
    fontSize: 14,
    color: "#666666",
    marginBottom: 4,
  },
  timestamp: {
    fontSize: 12,
    color: "#999999",
  },

  // Center container for loading/error states
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f5f5f5",
    padding: 20,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: "#666",
  },

  // Empty state styles
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 40,
    minHeight: 400,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 8,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 16,
    color: "#666",
    textAlign: "center",
    lineHeight: 22,
  },
  retryButton: {
    marginTop: 20,
    backgroundColor: "#1a1a2e",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  // Add to StyleSheet
  filterBar: {
    maxHeight: 50,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e0e0e0",
  },
  filterBarContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#f0f0f0",
    marginRight: 8,
  },
  filterChipActive: {
    backgroundColor: "#1a1a2e",
  },
  filterChipText: {
    fontSize: 14,
    color: "#666",
    fontWeight: "500",
  },
  filterChipTextActive: {
    color: "#fff",
  },
});
