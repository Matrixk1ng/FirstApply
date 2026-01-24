/**
 * User Jobs Hook
 * ===============
 * Manages applied/dismissed jobs in Supabase.
 */

import { useState, useEffect, useCallback } from 'react';
import { supabase } from './supabase';
import { useAuth } from './AuthContext';

export function useUserJobs() {
  const { user } = useAuth();
  const [appliedJobs, setAppliedJobs] = useState([]);
  const [dismissedJobs, setDismissedJobs] = useState([]);
  const [appliedUrls, setAppliedUrls] = useState(new Set());
  const [dismissedUrls, setDismissedUrls] = useState(new Set());
  const [loading, setLoading] = useState(true);

  // Fetch user's job statuses
  const fetchUserJobs = useCallback(async () => {
    if (!user) {
      setAppliedJobs([]);
      setDismissedJobs([]);
      setAppliedUrls(new Set());
      setDismissedUrls(new Set());
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('user_jobs')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const applied = data.filter(j => j.status === 'applied');
      const dismissed = data.filter(j => j.status === 'dismissed');

      setAppliedJobs(applied);
      setDismissedJobs(dismissed);
      setAppliedUrls(new Set(applied.map(j => j.job_url)));
      setDismissedUrls(new Set(dismissed.map(j => j.job_url)));
    } catch (e) {
      console.error('[useUserJobs] Fetch error:', e);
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
      const { error } = await supabase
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

      if (error) throw error;

      // Update local state
      setAppliedUrls(prev => new Set([...prev, job.url]));
      setDismissedUrls(prev => {
        const next = new Set(prev);
        next.delete(job.url);
        return next;
      });
      
      await fetchUserJobs(); // Refresh full list
      return { error: null };
    } catch (e) {
      console.error('[useUserJobs] markApplied error:', e);
      return { error: e.message };
    }
  };

  // Mark job as dismissed
  const markDismissed = async (job) => {
    if (!user) return { error: 'Not authenticated' };

    try {
      const { error } = await supabase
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

      if (error) throw error;

      // Update local state
      setDismissedUrls(prev => new Set([...prev, job.url]));
      setAppliedUrls(prev => {
        const next = new Set(prev);
        next.delete(job.url);
        return next;
      });

      await fetchUserJobs();
      return { error: null };
    } catch (e) {
      console.error('[useUserJobs] markDismissed error:', e);
      return { error: e.message };
    }
  };

  // Restore job (remove from applied/dismissed)
  const restoreJob = async (jobUrl) => {
    if (!user) return { error: 'Not authenticated' };

    try {
      const { error } = await supabase
        .from('user_jobs')
        .delete()
        .eq('user_id', user.id)
        .eq('job_url', jobUrl);

      if (error) throw error;

      // Update local state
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

      await fetchUserJobs();
      return { error: null };
    } catch (e) {
      console.error('[useUserJobs] restoreJob error:', e);
      return { error: e.message };
    }
  };

  // Check if job is hidden (applied or dismissed)
  const isJobHidden = (jobUrl) => {
    return appliedUrls.has(jobUrl) || dismissedUrls.has(jobUrl);
  };

  return {
    appliedJobs,
    dismissedJobs,
    appliedUrls,
    dismissedUrls,
    loading,
    markApplied,
    markDismissed,
    restoreJob,
    isJobHidden,
    refresh: fetchUserJobs,
  };
}