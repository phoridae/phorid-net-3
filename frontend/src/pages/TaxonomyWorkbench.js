import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Empty, Select, Spin, Tabs, Tag, Typography } from "antd";
import { Outlet, useMatch, useNavigate } from "react-router-dom";
import { taxonomySections } from "../components/taxonomy/TaxonomySection";
import WorkspaceEditor from "../components/taxonomy/WorkspaceEditor";
import { useAuth } from "../auth/AuthContext";
import { fetchTaxonomyWorkspaces } from "../utils/api/taxonomy";

const { Title, Paragraph } = Typography;

export default function TaxonomyWorkbench() {
  const { user, authLoading } = useAuth();
  const uid = authLoading ? null : user?.uid;
  return <Workbench key={uid || ""} uid={uid} authLoading={authLoading} />;
}

function Workbench({ uid, authLoading }) {
  const navigate = useNavigate();
  const sectionMatch = useMatch("/admin/taxonomy/:section/*");
  const activeSection = sectionMatch?.params.section || "species";
  const [workspaces, setWorkspaces] = useState(null);
  const storageKey = uid ? `taxonomy-workspace:${uid}` : null;
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(() => {
    try {
      return storageKey ? sessionStorage.getItem(storageKey) : null;
    } catch {
      return null;
    }
  });
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(null);
  const listRequest = useRef(null);
  const currentWorkspace = workspaces?.find((workspace) => workspace.id === selectedWorkspaceId);
  const loading = authLoading || (uid && workspaces === null && !error);

  const loadWorkspaces = useCallback(async () => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setError("");
    try {
      const available = await fetchTaxonomyWorkspaces({ signal: controller.signal });
      if (!controller.signal.aborted) setWorkspaces(available);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure.message || "Could not load taxonomy workspaces.");
      }
    }
  }, []);

  useEffect(() => {
    if (!uid) return;
    loadWorkspaces();
    return () => listRequest.current?.abort();
  }, [uid, loadWorkspaces]);

  useEffect(() => {
    if (!storageKey || workspaces === null) return;
    if (selectedWorkspaceId && !currentWorkspace) setSelectedWorkspaceId(null);
    try {
      if (currentWorkspace) sessionStorage.setItem(storageKey, currentWorkspace.id);
      else sessionStorage.removeItem(storageKey);
    } catch {
      // Selection does not depend on persistence being available.
    }
  }, [storageKey, workspaces, selectedWorkspaceId, currentWorkspace]);

  function saveWorkspace(workspace) {
    setEditor(null);
    setWorkspaces((available) => [...(available || []).filter((item) => item.id !== workspace.id), workspace]);
    setSelectedWorkspaceId(workspace.id);
    loadWorkspaces();
  }

  return (
    <div
      style={{
        backgroundColor: "#f6f6f6",
        minHeight: "100vh",
        padding: "48px 24px",
      }}
    >
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <Title level={2}>Taxonomy Workbench</Title>
        <Paragraph style={{ marginBottom: 32 }}>
          Curate taxonomic data, specimen evidence, characters, species descriptions, and identification resources.
        </Paragraph>
        <Paragraph type="secondary">Global scientific data, workspace-controlled curation.</Paragraph>
        <Card>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
            <label htmlFor="taxonomy-workspace" style={{ fontWeight: 600 }}>Workspace:</label>
            <Select
              id="taxonomy-workspace"
              style={{ width: "100%", maxWidth: 420 }}
              placeholder="Select a workspace"
              value={currentWorkspace?.id}
              onChange={setSelectedWorkspaceId}
              loading={!!loading}
              disabled={!workspaces?.length}
              showSearch
              optionFilterProp="label"
              options={workspaces?.map((workspace) => ({ value: workspace.id, label: workspace.name }))}
            />
            <Button type="primary" disabled={!uid} onClick={() => setEditor({ workspace: null })}>New workspace</Button>
            {currentWorkspace && <Button onClick={() => setEditor({ workspace: currentWorkspace })}>Edit workspace</Button>}
          </div>

          {currentWorkspace && (
            <div aria-label="Current workspace">
              <Title level={4}>{currentWorkspace.name}</Title>
              <Paragraph>{currentWorkspace.description || "No workspace description provided."}</Paragraph>
              <Paragraph>Visibility: <Tag>{currentWorkspace.visibility}</Tag></Paragraph>
              <Typography.Text type="secondary">All taxonomy admins can access this workspace.</Typography.Text>
            </div>
          )}
        </Card>
        {!sectionMatch && <Outlet />}
        <Tabs
            type="card"
            style={{ marginTop: 24 }}
            activeKey={activeSection}
            onChange={(section) => navigate(`/admin/taxonomy/${section}`)}
            items={taxonomySections.map(({ key, label }) => ({
              key, label, disabled: !currentWorkspace,
              children: key === activeSection && currentWorkspace ? <Outlet context={{ currentWorkspace }} /> : null,
            }))}
        />
        {loading ? (
          <Card><div role="status"><Spin size="small" /> Loading workspaces…</div></Card>
        ) : !uid ? (
          <Alert type="error" showIcon message="You must be signed in." />
        ) : error ? (
          <Alert
            type="error"
            showIcon
            message={workspaces ? "Unable to refresh workspaces" : "Unable to load workspaces"}
            description={error}
            action={<Button onClick={loadWorkspaces}>Retry</Button>}
          />
        ) : workspaces?.length === 0 ? (
          <Card>
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={false}>
              <Title level={4}>No workspaces yet</Title>
              <Paragraph>Create your first workspace to begin curating taxonomy data.</Paragraph>
            </Empty>
          </Card>
        ) : !currentWorkspace && (
          <Card><Paragraph>Select a workspace to begin working with taxonomy data.</Paragraph></Card>
        )}
        {editor && <WorkspaceEditor workspace={editor.workspace} onClose={() => setEditor(null)} onSaved={saveWorkspace} />}
      </div>
    </div>
  );
}
