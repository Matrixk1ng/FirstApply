/**
 * History Screen
 * ===============
 * Shows saved, applied, and dismissed jobs from Supabase.
 */

import { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  Linking,
  RefreshControl,
  Alert,
  ActivityIndicator,
  AppState,
} from "react-native";
import { useUserJobs } from "../../lib/useUserJobs";
import { SafeAreaView } from "react-native-safe-area-context";

function TabSelector({
  activeTab,
  onTabChange,
  savedCount,
  appliedCount,
  dismissedCount,
}) {
  return (
    <View style={styles.tabContainer}>
      <TouchableOpacity
        style={[styles.tab, activeTab === "saved" && styles.tabActive]}
        onPress={() => onTabChange("saved")}
      >
        <Text
          style={[styles.tabText, activeTab === "saved" && styles.tabTextActive]}
        >
          ⭐ Saved ({savedCount})
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.tab, activeTab === "applied" && styles.tabActive]}
        onPress={() => onTabChange("applied")}
      >
        <Text
          style={[styles.tabText, activeTab === "applied" && styles.tabTextActive]}
        >
          ✅ Applied ({appliedCount})
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.tab, activeTab === "dismissed" && styles.tabActive]}
        onPress={() => onTabChange("dismissed")}
      >
        <Text
          style={[styles.tabText, activeTab === "dismissed" && styles.tabTextActive]}
        >
          ❌ Skipped ({dismissedCount})
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function HistoryCard({ job, type, onPress, onRestore, onApply, restoring }) {
  const formattedDate = job.created_at
    ? new Date(job.created_at).toLocaleDateString()
    : "";

  const getStatusText = () => {
    switch (type) {
      case "saved":
        return "Saved";
      case "applied":
        return "Applied";
      case "dismissed":
        return "Skipped";
      default:
        return "";
    }
  };

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.7}>
      <View style={styles.cardContent}>
        <View style={styles.cardMain}>
          <Text style={styles.title} numberOfLines={2}>
            {job.job_title || job.title}
          </Text>
          <Text style={styles.company}>{job.job_company || job.company}</Text>
          <Text style={styles.date}>
            {getStatusText()} • {formattedDate}
          </Text>
        </View>

        <View style={styles.cardActions}>
          {type === "saved" && (
            <TouchableOpacity style={styles.applyButton} onPress={onApply}>
              <Text style={styles.applyButtonText}>Apply</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.restoreButton, restoring && styles.restoreButtonDisabled]}
            onPress={onRestore}
            disabled={restoring}
          >
            {restoring ? (
              <ActivityIndicator size="small" color="#666" />
            ) : (
              <Text style={styles.restoreButtonText}>↩️</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

function EmptyState({ type }) {
  const config = {
    saved: {
      icon: "⭐",
      title: "No saved jobs",
      subtitle: "Jobs you save for later will appear here",
    },
    applied: {
      icon: "📋",
      title: "No applications yet",
      subtitle: "Jobs you apply to will appear here",
    },
    dismissed: {
      icon: "🗑️",
      title: "No skipped jobs",
      subtitle: "Jobs you pass on will appear here",
    },
  };

  const { icon, title, subtitle } = config[type] || config.applied;

  return (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyIcon}>{icon}</Text>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySubtitle}>{subtitle}</Text>
    </View>
  );
}

function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;

  return (
    <View style={styles.errorBanner}>
      <Text style={styles.errorText}>{message}</Text>
      <TouchableOpacity onPress={onDismiss}>
        <Text style={styles.errorDismiss}>✕</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function HistoryScreen() {
  const [activeTab, setActiveTab] = useState("saved");
  const [restoringUrl, setRestoringUrl] = useState(null);
  const [pendingJob, setPendingJob] = useState(null);
  const waitingForReturn = useRef(false);
  const appState = useRef(AppState.currentState);

  const {
    appliedJobs,
    dismissedJobs,
    savedJobs,
    restoreJob,
    markApplied,
    refresh,
    loading,
    error,
    clearError,
  } = useUserJobs();

  // Listen for app state changes (user returning from browser)
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (
        appState.current.match(/inactive|background/) &&
        nextAppState === "active" &&
        waitingForReturn.current &&
        pendingJob
      ) {
        waitingForReturn.current = false;

        setTimeout(() => {
          Alert.alert("Did you apply?", "Mark this job as applied?", [
            { 
              text: "Not yet", 
              style: "cancel", 
              onPress: () => setPendingJob(null) 
            },
            {
              text: "Yes, I applied",
              onPress: async () => {
                const result = await markApplied({
                  url: pendingJob.job_url || pendingJob.url,
                  title: pendingJob.job_title || pendingJob.title,
                  company: pendingJob.job_company || pendingJob.company,
                });
                setPendingJob(null);
                if (result.error) {
                  Alert.alert("Error", "Failed to mark as applied. Please try again.");
                }
              },
            },
          ]);
        }, 500);
      }
      appState.current = nextAppState;
    });

    return () => subscription.remove();
  }, [pendingJob, markApplied]);

  const getCurrentJobs = () => {
    switch (activeTab) {
      case "saved":
        return savedJobs;
      case "applied":
        return appliedJobs;
      case "dismissed":
        return dismissedJobs;
      default:
        return [];
    }
  };

  const currentJobs = getCurrentJobs();

  const handleJobPress = (job) => {
    const url = job.job_url || job.url;
    if (url) {
      Linking.openURL(url).catch((err) => {
        console.error("[Browser] Error:", err);
        Alert.alert("Error", "Could not open the job link.");
      });
    }
  };

  const handleRestore = (job) => {
    const jobUrl = job.job_url || job.url;
    const jobTitle = job.job_title || job.title;

    Alert.alert("Restore Job", `Move "${jobTitle}" back to your feed?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Restore",
        onPress: async () => {
          setRestoringUrl(jobUrl);
          const result = await restoreJob(jobUrl);
          setRestoringUrl(null);
          if (result.error) {
            Alert.alert("Error", "Failed to restore job. Please try again.");
          }
        },
      },
    ]);
  };

  const handleApplyFromSaved = async (job) => {
    const url = job.job_url || job.url;

    if (url) {
      setPendingJob(job);
      waitingForReturn.current = true;
      await Linking.openURL(url);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
    <View style={styles.container}>
      <ErrorBanner message={error} onDismiss={clearError} />

      <TabSelector
        activeTab={activeTab}
        onTabChange={setActiveTab}
        savedCount={savedJobs.length}
        appliedCount={appliedJobs.length}
        dismissedCount={dismissedJobs.length}
      />

      <FlatList
        data={currentJobs}
        renderItem={({ item }) => (
          <HistoryCard
            job={item}
            type={activeTab}
            onPress={() => handleJobPress(item)}
            onRestore={() => handleRestore(item)}
            onApply={() => handleApplyFromSaved(item)}
            restoring={restoringUrl === (item.job_url || item.url)}
          />
        )}
        keyExtractor={(item) => item.job_url || item.url || item.id?.toString()}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={refresh}
            colors={["#1a1a2e"]}
          />
        }
        ListEmptyComponent={<EmptyState type={activeTab} />}
      />
    </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f5f5" },
  listContent: { paddingVertical: 8, paddingHorizontal: 8, flexGrow: 1 },

  // Error Banner
  errorBanner: {
    backgroundColor: "#fee2e2",
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  errorText: {
    color: "#dc2626",
    fontSize: 14,
    flex: 1,
  },
  errorDismiss: {
    color: "#dc2626",
    fontSize: 18,
    paddingLeft: 12,
  },

  // Tabs
  tabContainer: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e0e0e0",
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabActive: {
    borderBottomColor: "#1a1a2e",
  },
  tabText: {
    fontSize: 12,
    fontWeight: "500",
    color: "#666",
  },
  tabTextActive: {
    color: "#1a1a2e",
    fontWeight: "600",
  },

  // Card
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 8,
    marginVertical: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  cardContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  cardMain: {
    flex: 1,
  },
  cardActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  title: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#000",
    marginBottom: 4,
    lineHeight: 22,
  },
  company: {
    fontSize: 14,
    color: "#333",
    marginBottom: 4,
  },
  date: {
    fontSize: 12,
    color: "#666",
  },
  applyButton: {
    backgroundColor: "#1a1a2e",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 8,
  },
  applyButtonText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },
  restoreButton: {
    padding: 8,
  },
  restoreButtonDisabled: {
    opacity: 0.5,
  },
  restoreButtonText: {
    fontSize: 20,
  },

  // Empty State
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 40,
    minHeight: 300,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 8,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 14,
    color: "#666",
    textAlign: "center",
  },
});