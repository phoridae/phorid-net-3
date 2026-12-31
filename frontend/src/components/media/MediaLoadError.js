import React from "react";
import { Alert, Button } from "antd";
import { Link } from "react-router-dom";

export default function MediaLoadError({ error, status, title, onRetry }) {
  const message = status === 401 ? "Sign-in required" : status === 403 ? "Admin access required" : title;
  const action = status === 401 ? <Link to="/login">Sign in</Link>
    : status === 403 || status === 404 || !onRetry ? null : <Button size="small" onClick={onRetry}>Retry</Button>;
  return <Alert showIcon type="error" message={message} description={error} action={action} />;
}
