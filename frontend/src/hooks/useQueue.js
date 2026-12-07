import { useState, useEffect, useCallback } from 'react';
import { doctorsAPI } from '../services/api';
import { useSocket } from './useSocket';

export function useQueue(doctorId) {
  const [queue, setQueue] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const { socket } = useSocket();

  const fetchQueue = useCallback(async () => {
    if (!doctorId) {
      setQueue([]);
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      const res = await doctorsAPI.getQueue(doctorId);
      const responseData = res.data?.data;
      setQueue(Array.isArray(responseData) ? responseData : responseData?.tokens || []);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load queue');
    } finally {
      setIsLoading(false);
    }
  }, [doctorId]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  useEffect(() => {
    if (!socket || !doctorId) return;

    const handleQueueUpdated = ({ doctorId: id, tokens }) => {
      if (Number(id) === Number(doctorId)) {
        setQueue(tokens || []);
      }
    };

    socket.on('queue:updated', handleQueueUpdated);
    return () => {
      socket.off('queue:updated', handleQueueUpdated);
    };
  }, [socket, doctorId]);

  return { queue, isLoading, error, refetch: fetchQueue, setQueue };
}

export default useQueue;
