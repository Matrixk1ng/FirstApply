/**
 * Job Detail Screen
 * =================
 * Shows full job details including description, salary, location.
 * User can apply or dismiss from this screen.
 */

import { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Alert,
  ActivityIndicator,
  AppState,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useUserJobs } from "../../lib/useUserJobs";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";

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

// Safely parse JSON array from params
const parseJsonArray = (str) => {
  if (!str) return [];
  try {
    const parsed = JSON.parse(str);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export default function JobDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { markApplied, markDismissed, markSaved, isJobSaved } = useUserJobs();
  const [loading, setLoading] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const waitingForReturn = useRef(false);
  const appState = useRef(AppState.currentState);

  // Parse job data from params
  const job = {
    id: params.id,
    title: params.title,
    company: params.company,
    url: params.url,
    posted_date: params.posted_date,
    description: params.description || "",
    location: params.location || "",
    salary: params.salary || "",
    skills: parseJsonArray(params.skills),
    tags: parseJsonArray(params.tags),
  };

  // Check if job is already saved
  useEffect(() => {
    setIsSaved(isJobSaved(job.url));
  }, [job.url, isJobSaved]);

  // Listen for app state changes (user returning from browser)
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      // User returned to app from background
      if (
        appState.current.match(/inactive|background/) &&
        nextAppState === "active" &&
        waitingForReturn.current
      ) {
        waitingForReturn.current = false;

        // Small delay to ensure app is fully active
        setTimeout(() => {
          showAppliedAlert();
        }, 500);
      }
      appState.current = nextAppState;
    });

    return () => subscription.remove();
  }, []);

  const showAppliedAlert = () => {
    Alert.alert("Did you apply?", "Mark this job as applied?", [
      {
        text: "Not yet",
        style: "cancel",
      },
      {
        text: "Yes, I applied",
        onPress: async () => {
          setLoading(true);
          await markApplied(job);
          setLoading(false);
          router.back();
        },
      },
    ]);
  };

  const handleApply = async () => {
    if (job.url) {
      // Set flag so we know to show alert when user returns
      waitingForReturn.current = true;
      await Linking.openURL(job.url);
    }
  };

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

  const handleSave = async () => {
    setLoading(true);
    const result = await markSaved(job);
    setLoading(false);

    if (result.error) {
      Alert.alert("Error", "Failed to save job. Please try again.");
    } else {
      setIsSaved(true);
      Alert.alert("Saved!", "Job added to your saved list.", [
        { text: "OK" },
        { text: "View Saved", onPress: () => router.push("/(tabs)/history") },
      ]);
    }
  };

  const handleDismiss = () => {
    Alert.alert(
      "Dismiss job?",
      "This job will be moved to your dismissed list.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Dismiss",
          style: "destructive",
          onPress: async () => {
            setLoading(true);
            await markDismissed(job);
            setLoading(false);
            router.back();
          },
        },
      ],
    );
  };

  const handleOpenLink = () => {
    if (job.url) {
      Linking.openURL(job.url);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#1a1a2e" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar style="light" />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={true}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>{job.title}</Text>
          <Text style={styles.company}>{job.company}</Text>

          <View style={styles.metaRow}>
            {job.location ? (
              <View style={styles.metaItem}>
                <Text style={styles.metaIcon}>📍</Text>
                <Text style={styles.metaText}>{job.location}</Text>
              </View>
            ) : null}

            {job.posted_date ? (
              <View style={styles.metaItem}>
                <Text style={styles.metaIcon}>🕐</Text>
                <Text style={styles.metaText}>{job.posted_date}</Text>
              </View>
            ) : null}
          </View>

          {job.salary ? (
            <View style={styles.salaryBadge}>
              <Text style={styles.salaryText}>💰 {job.salary}</Text>
            </View>
          ) : null}

          {/* Tags */}
          {job.tags && job.tags.length > 0 && (
            <View style={styles.tagsContainer}>
              {job.tags.slice(0, 3).map((tag, index) => renderCategoryTag(tag, index))}
            </View>
          )}

          {/* Skills */}
          {job.skills && job.skills.length > 0 && (
            <View style={styles.skillsContainer}>
              {job.skills.slice(0, 8).map((skill, index) => renderSkillTag(skill, index))}
              {job.skills.length > 8 && (
                <View style={styles.moreSkillsTag}>
                  <Text style={styles.moreSkillsText}>
                    +{job.skills.length - 8}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Description */}
        {job.description ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Job Description</Text>
            <Text style={styles.description}>{stripHtml(job.description)}</Text>
          </View>
        ) : (
          <View style={styles.section}>
            <Text style={styles.noDescription}>
              No description available. Tap "View & Apply" to see full details
              on the company website.
            </Text>
          </View>
        )}

        {/* Link to original posting */}
        <TouchableOpacity style={styles.linkButton} onPress={handleOpenLink}>
          <Text style={styles.linkButtonText}>🔗 View Original Posting</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Bottom Action Buttons */}
      <View style={styles.bottomBar}>
        <TouchableOpacity style={styles.dismissButton} onPress={handleDismiss}>
          <Text style={styles.dismissButtonText}>Skip</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.saveButton, isSaved && styles.saveButtonActive]}
          onPress={handleSave}
          disabled={isSaved}
        >
          <Text
            style={[
              styles.saveButtonText,
              isSaved && styles.saveButtonTextActive,
            ]}
          >
            {isSaved ? "⭐ Saved" : "☆ Save"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.applyButton} onPress={handleApply}>
          <Text style={styles.applyButtonText}>Apply</Text>
        </TouchableOpacity>
      </View>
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
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 16,
  },
  header: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1a1a2e",
    marginBottom: 8,
  },
  company: {
    fontSize: 17,
    color: "#4a4a4a",
    marginBottom: 12,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    marginBottom: 12,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
  },
  metaIcon: {
    fontSize: 14,
    marginRight: 4,
  },
  metaText: {
    fontSize: 14,
    color: "#666",
  },
  salaryBadge: {
    backgroundColor: "#e8f5e9",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    alignSelf: "flex-start",
    marginBottom: 12,
  },
  salaryText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#2e7d32",
  },
  tagsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 10,
    gap: 6,
  },
  categoryTag: {
    backgroundColor: "#e3f2fd",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  categoryTagText: {
    fontSize: 12,
    color: "#1565c0",
    fontWeight: "600",
  },
  skillsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  skillTag: {
    backgroundColor: "#f3e5f5",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  skillTagText: {
    fontSize: 12,
    color: "#7b1fa2",
    fontWeight: "500",
  },
  moreSkillsTag: {
    backgroundColor: "#eeeeee",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  moreSkillsText: {
    fontSize: 12,
    color: "#666",
    fontWeight: "500",
  },
  section: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "600",
    color: "#1a1a2e",
    marginBottom: 12,
  },
  description: {
    fontSize: 15,
    lineHeight: 24,
    color: "#333",
  },
  noDescription: {
    fontSize: 15,
    color: "#666",
    fontStyle: "italic",
    textAlign: "center",
    paddingVertical: 20,
  },
  linkButton: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#ddd",
    marginBottom: 16,
  },
  linkButtonText: {
    fontSize: 15,
    color: "#1a1a2e",
    fontWeight: "500",
  },
  bottomBar: {
    flexDirection: "row",
    padding: 12,
    paddingBottom: 16,
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: "#e0e0e0",
    gap: 10,
  },
  dismissButton: {
    flex: 1,
    backgroundColor: "#f5f5f5",
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#ddd",
  },
  dismissButtonText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#666",
  },
  saveButton: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#f59e0b",
  },
  saveButtonActive: {
    backgroundColor: "#fef3c7",
  },
  saveButtonText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#f59e0b",
  },
  saveButtonTextActive: {
    color: "#d97706",
  },
  applyButton: {
    flex: 1.5,
    backgroundColor: "#1a1a2e",
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
  },
  applyButtonText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#fff",
  },
});