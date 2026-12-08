import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/features/auth';
import { invoicesApi } from '@/api/invoices.api';
import { periodToRangeParam } from '../constants';

/**
 * Custom hook that fetches authoritative Dashboard aggregates from the backend
 * for the selected date-range filter.
 * Prevents stale responses from overwriting newer selections via AbortController + request sequence.
 */
export function useDashboardData(period = 'Last 6 months') {
  const { isLoaded, isSignedIn } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState(null);

  const requestSeqRef = useRef(0);
  const abortRef = useRef(null);

  const range = periodToRangeParam(period);

  const loadData = useCallback(async (targetRange = range) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    try {
      setIsFetching(true);
      setError(null);

      const res = await invoicesApi.getDashboard(
        { range: targetRange },
        { signal: controller.signal }
      );

      if (seq !== requestSeqRef.current) return;
      setDashboard(res?.data || null);
    } catch (err) {
      if (err?.name === 'AbortError' || seq !== requestSeqRef.current) return;
      console.error('Failed to load dashboard data:', err);
      setError(err.message || 'Failed to load dashboard data. Please try again.');
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
        setIsFetching(false);
      }
    }
  }, [range]);

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      loadData(range);
    } else if (isLoaded && !isSignedIn) {
      setLoading(false);
      setIsFetching(false);
    }

    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [isLoaded, isSignedIn, range, loadData]);

  return {
    dashboard,
    loading,
    isFetching,
    error,
    reload: () => loadData(range),
  };
}

export default useDashboardData;
