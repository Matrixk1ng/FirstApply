/**
 * Feed Screen
 * ============
 * Shows new internships, tracks applied/dismissed in Supabase.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  Linking,
  ActivityIndicator,
  Modal,
  AppState,
} from 'react-native';
import { useUserJobs } from '../../lib/useUserJobs';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:8000';

const FILTER_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'software', label: 'Software' },
  { key: 'data', label: 'Data' },
  { key: 'product', label: 'Product' },
  { key: 'design', label: 'Design' },
  { key: 'marketing', label: 'Marketing' },
  { key: 'finance', label: 'Finance' },
];

function JobCard({ job, onPress }) {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.7}>
      <Text style={styles.title} numberOfLines={2}>{job.title}</Text>
      <Text style={styles.company} numberOfLines={1}>{job.company}</Text>
      {job.posted_date && <Text style={styles.date}>{job.posted_date}</Text>}
    </TouchableOpacity>
  );
}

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
          style={[styles.filterChip, activeFilter === filter.key && styles.filterChipActive]}
          onPress={() => onFilterChange(filter.key)}
        >
          <Text style={[styles.filterChipText, activeFilter === filter.key && styles.filterChipTextActive]}>
            {filter.label}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

function ActionModal({ visible, job, onApplied, onDismiss, onCancel, loading }) {
  if (!job) return null;

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <Text style={styles.modalTitle}>How'd it go?</Text>
          <Text style={styles.modalSubtitle} numberOfLines={2}>
            {job.title} at {job.company}
          </Text>

          <TouchableOpacity 
            style={[styles.modalButtonApplied, loading && styles.modalButtonDisabled]} 
            onPress={onApplied}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.modalButtonText}>✅ I Applied</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.modalButtonDismiss, loading && styles.modalButtonDisabled]} 
            onPress={onDismiss}
            disabled={loading}
          >
            <Text style={styles.modalButtonTextDark}>❌ Not Interested</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.modalButtonCancel} onPress={onCancel} disabled={loading}>
            <Text style={styles.modalButtonTextCancel}>Still Looking</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function EmptyState({ message }) {
  return (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyIcon}>📭</Text>
      <Text style={styles.emptyTitle}>{message || 'No internships yet'}</Text>
      <Text style={styles.emptySubtitle}>Check back soon!</Text>
    </View>
  );
}

export default function FeedScreen() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all');

  // Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [pendingJob, setPendingJob] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);

  // Track opened job and app state
  const appState = useRef(AppState.currentState);
  const openedJob = useRef(null);

  // Supabase job tracking
  const { appliedUrls, dismissedUrls, markApplied, markDismissed, refresh: refreshUserJobs } = useUserJobs();

  // Listen for app returning from background
  useEffect(() => {
    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, []);

  const handleAppStateChange = (nextAppState) => {
    if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
      if (openedJob.current) {
        setPendingJob(openedJob.current);
        setModalVisible(true);
        openedJob.current = null;
      }
    }
    appState.current = nextAppState;
  };

  const fetchJobs = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const response = await fetch(`${API_URL}/jobs`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const data = await response.json();
      if (data.success && data.jobs) {
        const sortedJobs = [...data.jobs].sort(
          (a, b) => new Date(b.posted_date) - new Date(a.posted_date)
        );
        setJobs(sortedJobs);
      }
    } catch (err) {
      console.error('[API] Error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // Filter out applied/dismissed jobs
  const visibleJobs = jobs.filter(
    (job) => !appliedUrls.has(job.url) && !dismissedUrls.has(job.url)
  );

  // Apply category filter
  const filteredJobs =
    activeFilter === 'all'
      ? visibleJobs
      : visibleJobs.filter((job) => job.title.toLowerCase().includes(activeFilter));

  const handleJobPress = (job) => {
    if (job.url) {
      openedJob.current = job;
      Linking.openURL(job.url).catch((err) => console.error('[Browser] Error:', err));
    }
  };

  const handleApplied = async () => {
    if (!pendingJob) return;
    setModalLoading(true);

    const { error } = await markApplied(pendingJob);
    
    setModalLoading(false);
    if (!error) {
      setModalVisible(false);
      setPendingJob(null);
    }
  };

  const handleDismiss = async () => {
    if (!pendingJob) return;
    setModalLoading(true);

    const { error } = await markDismissed(pendingJob);

    setModalLoading(false);
    if (!error) {
      setModalVisible(false);
      setPendingJob(null);
    }
  };

  const handleCancel = () => {
    setModalVisible(false);
    setPendingJob(null);
  };

  const handleRefresh = async () => {
    await Promise.all([fetchJobs(true), refreshUserJobs()]);
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#1a1a2e" />
        <Text style={styles.loadingText}>Loading internships...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FilterBar activeFilter={activeFilter} onFilterChange={setActiveFilter} />

      <FlatList
        data={filteredJobs}
        renderItem={({ item }) => (
          <JobCard job={item} onPress={() => handleJobPress(item)} />
        )}
        keyExtractor={(item) => item.id?.toString() || item.url}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={['#1a1a2e']}
          />
        }
        ListEmptyComponent={<EmptyState message="No matching internships" />}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.headerText}>
              {filteredJobs.length} internship{filteredJobs.length !== 1 ? 's' : ''} found
            </Text>
          </View>
        }
      />

      <ActionModal
        visible={modalVisible}
        job={pendingJob}
        onApplied={handleApplied}
        onDismiss={handleDismiss}
        onCancel={handleCancel}
        loading={modalLoading}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f5f5f5' },
  loadingText: { marginTop: 12, fontSize: 16, color: '#666' },
  listContent: { paddingVertical: 8, paddingHorizontal: 8, flexGrow: 1 },

  header: { paddingHorizontal: 8, paddingVertical: 12 },
  headerText: { fontSize: 14, color: '#666', fontWeight: '500' },

  filterBar: { backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e0e0e0',},
  filterBarContent: { paddingHorizontal: 12, paddingVertical: 12, alignItems: 'center', },
  filterChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f0f0f0', marginRight: 8, },
  filterChipActive: { backgroundColor: '#1a1a2e' },
  filterChipText: { fontSize: 14, color: '#666', fontWeight: '500', lineHeight: 20, },
  filterChipTextActive: { color: '#fff' },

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
  title: { fontSize: 18, fontWeight: 'bold', color: '#000', marginBottom: 4, lineHeight: 24 },
  company: { fontSize: 16, color: '#333', marginBottom: 8 },
  date: { fontSize: 14, color: '#666' },

  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40, minHeight: 300 },
  emptyIcon: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', marginBottom: 8 },
  emptySubtitle: { fontSize: 16, color: '#666', textAlign: 'center' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: '#fff', borderRadius: 16, padding: 24, width: '85%', alignItems: 'center' },
  modalTitle: { fontSize: 22, fontWeight: 'bold', color: '#1a1a2e', marginBottom: 8 },
  modalSubtitle: { fontSize: 16, color: '#666', textAlign: 'center', marginBottom: 24 },
  modalButtonApplied: { backgroundColor: '#22c55e', paddingVertical: 14, paddingHorizontal: 32, borderRadius: 10, width: '100%', alignItems: 'center', marginBottom: 12 },
  modalButtonDismiss: { backgroundColor: '#f0f0f0', paddingVertical: 14, paddingHorizontal: 32, borderRadius: 10, width: '100%', alignItems: 'center', marginBottom: 12 },
  modalButtonCancel: { paddingVertical: 12 },
  modalButtonDisabled: { opacity: 0.6 },
  modalButtonText: { fontSize: 16, fontWeight: '600', color: '#fff' },
  modalButtonTextDark: { fontSize: 16, fontWeight: '600', color: '#333' },
  modalButtonTextCancel: { fontSize: 16, color: '#999' },
});