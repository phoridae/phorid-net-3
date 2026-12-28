import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Input, Modal, Space, Spin, Table, Typography } from "antd";
import { useOutletContext } from "react-router-dom";
import {
  deleteSpeciesDescription, duplicateSpeciesDescription, fetchSpeciesDescription, fetchWorkspaceDescriptions,
  fetchWorkspaceSpecies, updateDescriptionMetadata,
} from "../../utils/api/taxonomy";
import { DescriptionFields, DescriptionSpeciesSelect, Researcher, basisLabel, descriptionMetadata, sexLabel } from "./DescriptionEvidence";
import DescriptionSynthesisEditor from "./DescriptionSynthesisEditor";
import SavedDescription from "./SavedDescription";
import { speciesName } from "./SpeciesManager";

const { Title, Text } = Typography;
const LIST = { mode: "list" };

export default function DescriptionManager() {
  const { currentWorkspace } = useOutletContext() || {};
  return currentWorkspace?.id ? <WorkspaceDescriptions key={currentWorkspace.id} workspace={currentWorkspace} /> : null;
}

function WorkspaceDescriptions({ workspace }) {
  const [species, setSpecies] = useState(null);
  const [speciesError, setSpeciesError] = useState("");
  const [speciesRetry, setSpeciesRetry] = useState(0);
  const [filter, setFilter] = useState("");
  const [list, setList] = useState(null);
  const [revision, setRevision] = useState(0);
  const [view, setView] = useState(LIST);
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState(null);
  const currentList = list?.filter === filter && list.revision === revision ? list : null;

  useEffect(() => {
    const controller = new AbortController();
    fetchWorkspaceSpecies(workspace.id, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setSpecies(data);
    }).catch((failure) => {
      if (!controller.signal.aborted) setSpeciesError(failure.message);
    });
    return () => controller.abort();
  }, [workspace.id, speciesRetry]);

  useEffect(() => {
    const controller = new AbortController();
    fetchWorkspaceDescriptions(workspace.id, { speciesId: filter, signal: controller.signal }).then((rows) => {
      if (!controller.signal.aborted) setList({ filter, revision, rows });
    }).catch((failure) => {
      if (!controller.signal.aborted) setList({ filter, revision, error: failure.message });
    });
    return () => controller.abort();
  }, [workspace.id, filter, revision]);

  function refresh() { setRevision((value) => value + 1); }
  function open(id) {
    setNotice("");
    setView({ mode: "detail", id });
  }
  function saved(id, message) {
    setNotice(message);
    setView({ mode: "detail", id });
    refresh();
  }
  function actions(row) {
    return <Space wrap>
      <Button size="small" onClick={() => open(row.id)}>View description</Button>
      <Button size="small" onClick={() => setDialog({ mode: "duplicate", id: row.id })}>Duplicate</Button>
      <Button size="small" danger onClick={() => setDialog({ mode: "delete", id: row.id })}>Delete</Button>
    </Space>;
  }

  const names = new Map(species?.map((item) => [String(item.id), speciesName(item)]));
  const columns = [
    { title: "Species", dataIndex: "species_id", render: (id) => names.get(id) || `Species #${id}` },
    { title: "Interpretation label", dataIndex: "interpretation_label", render: (label) => label || "—" },
    { title: "Sex scope", dataIndex: "sex_scope", render: sexLabel },
    { title: "Basis", dataIndex: "basis", render: basisLabel },
    { title: "Specimens examined", dataIndex: "specimens_examined_count" },
    { title: "Characters described", dataIndex: "scored_characters_count" },
    { title: "Prepared by", dataIndex: "prepared_by_uid", render: (uid) => <Researcher uid={uid} /> },
    { title: "Last updated", dataIndex: "updated_at", render: (value) => value ? new Date(value).toLocaleString() : "—" },
    { title: "Actions", key: "actions", render: (_, row) => actions(row) },
  ];

  return (
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      {notice && <Alert type="success" showIcon message={notice} closable onClose={() => setNotice("")} />}
      {view.mode === "list" && (
        <Card>
          <Space direction="vertical" size="middle" style={{ width: "100%" }}>
            <Title level={3} style={{ margin: 0 }}>Descriptions</Title>
            <Space wrap align="end">
              <Space direction="vertical" size={4}>
                <label htmlFor="description-species-filter">Filter by species</label>
                <DescriptionSpeciesSelect id="description-species-filter" all species={species || []} value={filter} onChange={(id) => {
                  if (id === filter) return;
                  setList(null);
                  setFilter(id);
                }} />
              </Space>
              <Button type="primary" disabled={!species?.length} onClick={() => {
                setNotice("");
                setView({ mode: "new" });
              }}>New description</Button>
              <Text type="secondary">Literature digitization is planned.</Text>
            </Space>
            {speciesError && <Alert showIcon type="error" message={speciesError} action={<Button size="small" onClick={() => {
              setSpeciesError("");
              setSpeciesRetry(speciesRetry + 1);
            }}>Retry species</Button>} />}
            {species && !species.length && <Text>Add a species to this workspace to create descriptions.</Text>}
            {currentList?.error ? <Alert showIcon type="error" message={currentList.error}
              action={<Button size="small" onClick={refresh}>Retry descriptions</Button>} /> :
              <Table rowKey="id" size="small" columns={columns} dataSource={currentList?.rows || []}
                loading={!currentList} pagination={{ pageSize: 15, hideOnSinglePage: true }} scroll={{ x: 1000 }}
                locale={{ emptyText: "No saved descriptions match this workspace and species filter." }} />}
          </Space>
        </Card>
      )}
      {view.mode === "new" && <DescriptionSynthesisEditor workspace={workspace} species={species} onSaved={saved} onCancel={() => setView(LIST)} />}
      {view.mode === "detail" && (
        <DescriptionDetail key={`${view.id}:${revision}`} id={view.id} workspace={workspace}
          onBack={() => { setNotice(""); setView(LIST); }}
          onSaved={saved} onDialog={setDialog} />
      )}
      {dialog && <DescriptionAction dialog={dialog} onCancel={() => setDialog(null)} onDone={(id) => {
        setDialog(null);
        if (dialog.mode === "duplicate") saved(id, "Description duplicated.");
        else {
          setNotice("Description deleted.");
          setView(LIST);
          refresh();
        }
      }} />}
    </Space>
  );
}

function DescriptionDetail({ id, workspace, onBack, onSaved, onDialog }) {
  const [description, setDescription] = useState(null);
  const [mode, setMode] = useState("view");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchSpeciesDescription(id, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      if (data.workspace.id !== workspace.id) setError("This description belongs to a different workspace.");
      else setDescription(data);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [id, workspace.id, retry]);

  if (mode === "synthesis") return (
    <DescriptionSynthesisEditor workspace={workspace} saved={description}
      onSaved={onSaved} onCancel={() => setMode("view")} />
  );
  if (mode === "metadata") return <MetadataEditor description={description} onSaved={onSaved} onCancel={() => setMode("view")} />;
  return <>
    <Button onClick={onBack}>Back to descriptions</Button>
    {error && <Alert showIcon type="error" message={error} action={<Button size="small" onClick={() => {
      setError("");
      setRetry(retry + 1);
    }}>Retry description</Button>} />}
    {!description && !error && <Space><Spin /><Text>Loading saved description…</Text></Space>}
    {description && <SavedDescription description={description} onMetadata={() => setMode("metadata")}
      onSynthesis={() => setMode("synthesis")} onDuplicate={() => onDialog({ mode: "duplicate", id })}
      onDelete={() => onDialog({ mode: "delete", id })} />}
  </>;
}

function MetadataEditor({ description, onSaved, onCancel }) {
  const [draft, setDraft] = useState(() => descriptionMetadata(description));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  async function save() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const row = await updateDescriptionMetadata(description.id, draft);
      onSaved(row.id, "Description metadata saved.");
    } catch (failure) {
      setError(failure.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <Card title="Edit description metadata">
    <Space direction="vertical" style={{ width: "100%" }}>
      <DescriptionFields draft={draft} onChange={setDraft} disabled={busy} />
      {error && <Alert showIcon type="error" message={error} />}
      <Space>
        <Button type="primary" loading={busy} onClick={save}>Save metadata</Button>
        <Button disabled={busy} onClick={onCancel}>Cancel</Button>
      </Space>
    </Space>
  </Card>;
}

function DescriptionAction({ dialog, onCancel, onDone }) {
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const duplicate = dialog.mode === "duplicate";

  async function confirm() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      if (duplicate) {
        const row = await duplicateSpeciesDescription(dialog.id, label.trim() ? { interpretation_label: label } : {});
        onDone(row.id);
      } else {
        await deleteSpeciesDescription(dialog.id);
        onDone();
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <Modal open title={duplicate ? "Duplicate description" : "Delete description?"} okText={duplicate ? "Duplicate" : "Delete"}
    onOk={confirm} onCancel={() => { if (!busy) onCancel(); }} confirmLoading={busy} maskClosable={!busy}
    okButtonProps={{ danger: !duplicate }} cancelButtonProps={{ disabled: busy }}>
    <Space direction="vertical" style={{ width: "100%" }}>
      {duplicate ? <>
        <label htmlFor="duplicate-description-label">New interpretation label (optional)</label>
        <Input id="duplicate-description-label" value={label} maxLength={255} disabled={busy} onChange={(event) => setLabel(event.target.value)} />
        <Text type="secondary">Leave blank to copy the original label.</Text>
      </> : <Text>This removes the saved interpretation and its evidence links. The underlying specimens and specimen observations will still be available.</Text>}
      {error && <Alert showIcon type="error" message={error} />}
    </Space>
  </Modal>;
}
