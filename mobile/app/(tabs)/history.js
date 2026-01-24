/**
 * History Screen
 * ===============
 * Shows applied and dismissed jobs from Supabase.
 */

import { useState } from 'react';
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
} from 'react-native';
import { useUserJobs } from '../../lib/useUserJobs';

function TabSelector({ activeTab, onTabChange, appliedCount, dismissedCount }) {
  return (
    <View style={styles.tabContainer}>
      <TouchableOpacity
        style={[styles.tab, activeTab === 'applied' && styles.tabActive]}
        onPress={() => onTabChange('applied')}
      >
        <Text style={[styles.tabText, activeTab === 'applied' && styles.tabTextActive]}>
          ✅ Applied ({appliedCount})
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.tab, activeTab === 'dismissed' && styles.tabActive]}
        onPress={() => onTabChange('dismissed')}
      >
        <Text style={[styles.tabText, activeTab === 'dismissed' && styles.tabTextActive]}>
          ❌ Dismissed ({dismissedCount})
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function HistoryCard({ job, type, onPress, onRestore, restoring }) {
  const formattedDate = job.created_at
    ? new Date(job.created_at).toLocaleDateString()
    : '';

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.7}>
      <View style={styles.cardContent}>
        <View style={styles.cardMain}>
          <Text style={styles.title} numberOfLines={2}>
            {job.job_title || job.title}
          </Text>
          <Text style={styles.company}>{job.job_company || job.company}</Text>
          <Text style={styles.date}>
            {type === 'applied' ? 'Applied' : 'Dismissed'} • {formattedDate}
          </Text>
        </View>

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
    </TouchableOpacity>
  );
}

function EmptyState({ type }) {
  const isApplied = type === 'applied';
  return (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyIcon}>{isApplied ? '📋' : '🗑️'}</Text>
      <Text style={styles.emptyTitle}>
        {isApplied ? 'No applications yet' : 'No dismissed jobs'}
      </Text>
      <Text style={styles.emptySubtitle}>
        {isApplied
          ? 'Jobs you apply to will appear here'
          : 'Jobs you pass on will appear here'}
      </Text>
    </View>
  );
}

export default function HistoryScreen() {
  const [activeTab, setActiveTab] = useState('applied');
  const [restoringUrl, setRestoringUrl] = useState(null);

  const {
    appliedJobs,
    dismissedJobs,
    restoreJob,
    refresh,
    loading,
  } = useUserJobs();

  const currentJobs = activeTab === 'applied' ? appliedJobs : dismissedJobs;

  const handleJobPress = (job) => {
    const url = job.job_url || job.url;
    if (url) {
      Linking.openURL(url).catch((err) => console.error('[Browser] Error:', err));
    }
  };

  const handleRestore = (job) => {
    const jobUrl = job.job_url || job.url;
    const jobTitle = job.job_title || job.title;

    Alert.alert(
      'Restore Job',
      `Move "${jobTitle}" back to your feed?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          onPress: async () => {
            setRestoringUrl(jobUrl);
            await restoreJob(jobUrl);
            setRestoringUrl(null);
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <TabSelector
        activeTab={activeTab}
        onTabChange={setActiveTab}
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
            colors={['#1a1a2e']}
          />
        }
        ListEmptyComponent={<EmptyState type={activeTab} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  listContent: { paddingVertical: 8, paddingHorizontal: 8, flexGrow: 1 },

  // Tabs
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: '#1a1a2e',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#666',
  },
  tabTextActive: {
    color: '#1a1a2e',
    fontWeight: '600',
  },

  // Card
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 8,
    marginVertical: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  cardContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardMain: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 4,
    lineHeight: 22,
  },
  company: {
    fontSize: 14,
    color: '#333',
    marginBottom: 4,
  },
  date: {
    fontSize: 12,
    color: '#666',
  },
  restoreButton: {
    padding: 12,
    marginLeft: 8,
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
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
    minHeight: 300,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },
});