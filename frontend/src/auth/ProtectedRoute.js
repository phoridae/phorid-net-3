import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";

export default function ProtectedRoute({ children }) {
  const { user, authLoading } = useAuth();
  if (authLoading) return <div role="status">Checking your session…</div>;
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}
