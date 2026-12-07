import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token') || null);
  const [loading, setLoading] = useState(true);
  const [otpSession, setOtpSession] = useState(null); // { email, purpose, devOtp }

  // Load user profile on initial load if token exists
  useEffect(() => {
    const fetchUser = async () => {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const response = await api.get('/auth/me');
        if (response.data.success) {
          setUser(response.data.user);
        } else {
          logout();
        }
      } catch (err) {
        console.error('Failed to restore session:', err.message);
        logout();
      } finally {
        setLoading(false);
      }
    };

    fetchUser();
  }, [token]);

  const login = async (email, password) => {
    const response = await api.post('/auth/login', { email, password });
    if (response.data.requiresOtp) {
      setOtpSession({
        email,
        purpose: 'LOGIN',
        devOtp: response.data.dev_otp,
      });
      return { requiresOtp: true, devOtp: response.data.dev_otp };
    }
    return response.data;
  };

  const verifyOtp = async (email, otp, purpose = 'LOGIN') => {
    const response = await api.post('/auth/verify-otp', { email, otp, purpose });
    if (response.data.success && response.data.token) {
      localStorage.setItem('token', response.data.token);
      setToken(response.data.token);
      setUser(response.data.user);
      setOtpSession(null);
      return response.data;
    }
    throw new Error(response.data.error || 'Verification failed');
  };

  const register = async (userData) => {
    const response = await api.post('/auth/register', userData);
    return response.data;
  };

  const requestNewOtp = async (email, purpose = 'LOGIN') => {
    const response = await api.post('/auth/request-otp', { email, purpose });
    if (response.data.dev_otp) {
      setOtpSession((prev) => ({
        ...prev,
        devOtp: response.data.dev_otp,
      }));
    }
    return response.data;
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    setOtpSession(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        otpSession,
        setOtpSession,
        isAuthenticated: !!token && !!user,
        login,
        verifyOtp,
        register,
        requestNewOtp,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
