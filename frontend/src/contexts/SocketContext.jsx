import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (
  window.location.port === '5173' ? 'http://localhost:5000' : window.location.origin
);

export function SocketProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const socketRef = useRef(null);
  const [socketInstance, setSocketInstance] = useState(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!socketRef.current) {
      const socket = io(SOCKET_URL, {
        autoConnect: false,
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        timeout: 20000,
        auth: (cb) => {
          const token = localStorage.getItem('sq_access_token');
          cb({ token });
        },
      });

      socket.on('connect', () => {
        setIsConnected(true);
      });

      socket.on('disconnect', () => {
        setIsConnected(false);
      });

      socket.on('connect_error', (error) => {
        console.warn('Socket connection error:', error.message);
        setIsConnected(false);
      });
      socketRef.current = socket;
      setSocketInstance(socket);
    }
  }, []);

  useEffect(() => {
    if (!socketInstance) return;
    if (socketInstance.connected) socketInstance.disconnect();
    socketInstance.connect();
  }, [isAuthenticated, socketInstance]);

  // Cleanup on provider unmount
  useEffect(() => {
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, []);

  // Ensure socket is connected before emitting room events (supports public tracking & display pages)
  const ensureConnected = useCallback(() => {
    const socket = socketRef.current;
    if (socket && !socket.connected) {
      socket.connect();
    }
    return socket;
  }, []);

  const joinTokenRoom = useCallback((qrSecret) => {
    const socket = ensureConnected();
    if (!socket || !qrSecret) return;

    const emitJoin = () => {
      socket.emit('join:token', { qrSecret });
    };

    if (socket.connected) {
      emitJoin();
    } else {
      socket.once('connect', emitJoin);
    }
  }, [ensureConnected]);

  const joinDoctorRoom = useCallback((doctorId) => {
    const socket = ensureConnected();
    if (!socket || !doctorId) return;

    const emitJoin = () => {
      socket.emit('join:doctor', { doctorId });
    };

    if (socket.connected) {
      emitJoin();
    } else {
      socket.once('connect', emitJoin);
    }
  }, [ensureConnected]);

  const joinDisplayRoom = useCallback((doctorId) => {
    const socket = ensureConnected();
    if (!socket || !doctorId) return;

    const emitJoin = () => {
      socket.emit('join:display', { doctorId });
    };

    if (socket.connected) {
      emitJoin();
    } else {
      socket.once('connect', emitJoin);
    }
  }, [ensureConnected]);

  const leaveRoom = useCallback((room) => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    socket.emit('leave:room', { room });
  }, []);

  const value = {
    socket: socketInstance,
    isConnected,
    joinTokenRoom,
    joinDoctorRoom,
    joinDisplayRoom,
    leaveRoom,
  };

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return ctx;
}

export default SocketContext;
