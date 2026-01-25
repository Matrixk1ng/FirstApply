/**
 * User Jobs Hook
 * ===============
 * Manages applied/dismissed/saved jobs in Supabase.
 * Includes error handling and loading states.
 */

import { useState, useEffect, useCallback } from 'react';
import { supabase } from './supabase';
import { useAuth } from './AuthContext';

export function useUserJobs() {
  const { user } = useAuth();
  const [appliedJobs, setAppliedJobs] = useState([]);
  const [dismissedJobs, setDismissedJobs] = useState([]);
  const [savedJobs, setSavedJobs] = useState([]);
  const [appliedUrls, setAppliedUrls] = useState(new Set());
  const [dismissedUrls, setDismissedUrls] = useState(new Set());
  const [savedUrls, setSavedUrls] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Fetch user's job statuses
  const fetchUserJobs = useCallback(async () => {
    if (!user) {
      setAppliedJobs([]);
      setDismissedJobs([]);
      setSavedJobs([]);
      setAppliedUrls(new Set());
      setDismissedUrls(new Set());
      setSavedUrls(new Set());
      setLoading(false);
      return;
    }

    try {
      setError(null);
      const { data, error: fetchError } = await supabase
        .from('user_jobs')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;

      const applied = data.filter(j => j.status === 'applied');
      const dismissed = data.filter(j => j.status === 'dismissed');
      const saved = data.filter(j => j.status === 'saved');

      setAppliedJobs(applied);
      setDismissedJobs(dismissed);
      setSavedJobs(saved);
      setAppliedUrls(new Set(applied.map(j => j.job_url)));
      setDismissedUrls(new Set(dismissed.map(j => j.job_url)));
      setSavedUrls(new Set(saved.map(j => j.job_url)));
    } catch (e) {
      console.error('[useUserJobs] Fetch error:', e);
      setError('Failed to load your jobs. Pull to refresh.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchUserJobs();
  }, [fetchUserJobs]);

  // Mark job as applied
  const markApplied = async (job) => {
    if (!user) return { error: 'Not authenticated' };

    try {
      setError(null);
      const { error: upsertError } = await supabase
        .from('user_jobs')
        .upsert({
          user_id: user.id,
          job_url: job.url,
          status: 'applied',
          job_title: job.title,
          job_company: job.company,
        }, {
          onConflict: 'user_id,job_url',
        });

      if (upsertError) throw upsertError;

      // Update local state immediately
      setAppliedUrls(prev => new Set([...prev, job.url]));
      setDismissedUrls(prev => {
        const next = new Set(prev);
        next.delete(job.url);
        return next;
      });
      setSavedUrls(prev => {
        const next = new Set(prev);
        next.delete(job.url);
        return next;
      });
      
      await fetchUserJobs();
      return { error: null };
    } catch (e) {
      console.error('[useUserJobs] markApplied error:', e);
      setError('Failed to mark as applied. Try again.');
      return { error: e.message };
    }
  };

  // Mark job as dismissed
  const markDismissed = async (job) => {
    if (!user) return { error: 'Not authenticated' };

    try {
      setError(null);
      const { error: upsertError } = await supabase
        .from('user_jobs')
        .upsert({
          user_id: user.id,
          job_url: job.url,
          status: 'dismissed',
          job_title: job.title,
          job_company: job.company,
        }, {
          onConflict: 'user_id,job_url',
        });

      if (upsertError) throw upsertError;

      // Update local state immediately
      setDismissedUrls(prev => new Set([...prev, job.url]));
      setAppliedUrls(prev => {
        const next = new Set(prev);
        next.delete(job.url);
        return next;
      });
      setSavedUrls(prev => {
        const next = new Set(prev);
        next.delete(job.url);
        return next;
      });

      await fetchUserJobs();
      return { error: null };
    } catch (e) {
      console.error('[useUserJobs] markDismissed error:', e);
      setError('Failed to dismiss job. Try again.');
      return { error: e.message };
    }
  };

  // Mark job as saved
  const markSaved = async (job) => {
    if (!user) return { error: 'Not authenticated' };

    try {
      setError(null);
      const { error: upsertError } = await supabase
        .from('user_jobs')
        .upsert({
          user_id: user.id,
          job_url: job.url,
          status: 'saved',
          job_title: job.title,
          job_company: job.company,
        }, {
          onConflict: 'user_id,job_url',
        });

      if (upsertError) throw upsertError;

      // Update local state immediately
      setSavedUrls(prev => new Set([...prev, job.url]));

      await fetchUserJobs();
      return { error: null };
    } catch (e) {
      console.error('[useUserJobs] markSaved error:', e);
      setError('Failed to save job. Try again.');
      return { error: e.message };
    }
  };

  // Restore job (remove from applied/dismissed/saved)
  const restoreJob = async (jobUrl) => {
    if (!user) return { error: 'Not authenticated' };

    try {
      setError(null);
      const { error: deleteError } = await supabase
        .from('user_jobs')
        .delete()
        .eq('user_id', user.id)
        .eq('job_url', jobUrl);

      if (deleteError) throw deleteError;

      // Update local state immediately
      setAppliedUrls(prev => {
        const next = new Set(prev);
        next.delete(jobUrl);
        return next;
      });
      setDismissedUrls(prev => {
        const next = new Set(prev);
        next.delete(jobUrl);
        return next;
      });
      setSavedUrls(prev => {
        const next = new Set(prev);
        next.delete(jobUrl);
        return next;
      });

      await fetchUserJobs();
      return { error: null };
    } catch (e) {
      console.error('[useUserJobs] restoreJob error:', e);
      setError('Failed to restore job. Try again.');
      return { error: e.message };
    }
  };

  // Check if job is hidden (applied or dismissed - NOT saved)
  const isJobHidden = (jobUrl) => {
    return appliedUrls.has(jobUrl) || dismissedUrls.has(jobUrl);
  };

  // Check specific statuses
  const isJobSaved = (jobUrl) => savedUrls.has(jobUrl);
  const isJobApplied = (jobUrl) => appliedUrls.has(jobUrl);
  const isJobDismissed = (jobUrl) => dismissedUrls.has(jobUrl);

  // Clear error
  const clearError = () => setError(null);

  return {
    appliedJobs,
    dismissedJobs,
    savedJobs,
    appliedUrls,
    dismissedUrls,
    savedUrls,
    loading,
    error,
    markApplied,
    markDismissed,
    markSaved,
    restoreJob,
    isJobHidden,
    isJobSaved,
    isJobApplied,
    isJobDismissed,
    clearError,
    refresh: fetchUserJobs,
  };
}