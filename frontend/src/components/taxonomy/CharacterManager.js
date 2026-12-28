import React, { useEffect, useState } from "react";
import { Alert, Button, Card, Empty, Modal, Popconfirm, Space, Table, Tag, Typography } from "antd";
import { useOutletContext } from "react-router-dom";
import { addWorkspaceCharacter, fetchWorkspaceCharacters, removeWorkspaceCharacter } from "../../utils/api/taxonomy";
import CharacterBrowser, { CharacterValues } from "./CharacterBrowser";
import CharacterEditor, { CreateCharacterForm } from "./CharacterEditor";

const { Title, Paragraph } = Typography;

function AddCharacter({ workspace, source, onClose, onAdded }) {
  const [mode, setMode] = useState(source ? "create" : "browse");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const addedCharacter = (character) => onAdded(`${character.name} added to workspace.`);
  async function addExisting(character) {
    setBusy(true); setError("");
    try {
      try { await addWorkspaceCharacter(workspace.id, character.id); }
      catch (failure) {
        if (failure.status !== 409) throw failure;
        const current = await fetchWorkspaceCharacters(workspace.id);
        if (!current.some((item) => item.id === character.id)) throw failure;
      }
      addedCharacter(character);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <Modal open title={source ? "Create a new interpretation" : "Add character"} footer={null}
    width={mode === "browse" ? 1100 : 1000} closable={!busy} maskClosable={!busy} onCancel={() => { if (!busy) onClose(); }}>
    <Paragraph>Characters and states are global reusable definitions. Workspace membership only selects a working set. Reuse definitions you agree with; create a new character for a substantively different interpretation.</Paragraph>
    {!source && <Space wrap style={{ marginBottom: 24 }}>
      <Button disabled={busy} type={mode === "browse" ? "primary" : "default"} onClick={() => { setError(""); setMode("browse"); }}>Browse existing characters</Button>
      <Button disabled={busy} type={mode === "create" ? "primary" : "default"} onClick={() => setMode("create")}>Create new character</Button>
    </Space>}
    {mode === "create" && error && <Alert type="error" message={error} />}
    {mode === "browse" ? <CharacterBrowser workspaceId={workspace.id} onAdded={onAdded} onBusyChange={setBusy} />
      : <CreateCharacterForm workspace={workspace} source={source} onCreated={addedCharacter} onUseExisting={addExisting} onBusyChange={setBusy} />}
  </Modal>;
}

function WorkspaceCharacters({ workspace }) {
  const [characters, setCharacters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [source, setSource] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); let active = true;
    setLoading(true); setError("");
    fetchWorkspaceCharacters(workspace.id, { signal: controller.signal })
      .then((data) => { if (active) setCharacters(data); })
      .catch((failure) => { if (active && failure.name !== "AbortError") setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [workspace.id, reload]);
  const refresh = () => setReload((value) => value + 1);
  async function remove(character) {
    setRemoving(true); setError(""); setNotice("");
    try { await removeWorkspaceCharacter(workspace.id, character.id); setNotice(`${character.name} removed from this workspace. The global character and states remain available.`); refresh(); }
    catch (failure) { setError(failure.message); }
    finally { setRemoving(false); }
  }
  return <Card>
    <Space wrap style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
      <Title level={3} style={{ margin: 0 }}>Characters in this workspace</Title>
      <Button type="primary" disabled={loading || !!error} onClick={() => { setSource(null); setAdding(true); }}>Add character</Button>
    </Space>
    <Paragraph>Global reusable characters selected for {workspace.name}. A workspace's working set does not imply scientific ownership.</Paragraph>
    {notice && <Alert type="success" message={notice} style={{ marginBottom: 16 }} />}
    {error && <Alert type="error" message={error} action={<Button onClick={refresh}>Retry</Button>} style={{ marginBottom: 16 }} />}
    <Table rowKey="id" dataSource={characters} loading={loading} pagination={{ pageSize: 10 }} scroll={{ x: 1000 }} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No characters have been selected for this workspace yet." /> }} columns={[
      { title: "Character", dataIndex: "name" }, { title: "Anatomical region", dataIndex: "anatomical_region", render: (value) => value || "—" },
      { title: "Data type", render: (_, character) => <Tag>{character.data_type === "categorical" ? "Categorical" : "Numeric range"}</Tag> },
      { title: "States / unit", render: (_, character) => <CharacterValues character={character} /> },
      { title: "Order", dataIndex: "display_order" },
      { title: "Actions", render: (_, character) => <Space wrap>
        <Button disabled={loading || removing} onClick={() => setEditingId(character.id)}>View/edit character</Button>
        <Popconfirm title="Remove character from workspace?" description="The global character and its states will remain available. It will not be removed from other workspaces. Observations in this workspace may prevent removal." onConfirm={() => remove(character)}><Button danger disabled={loading || removing}>Remove from workspace</Button></Popconfirm>
      </Space> },
    ]} />
    {adding && <AddCharacter workspace={workspace} source={source} onClose={() => setAdding(false)} onAdded={(message) => { setAdding(false); setNotice(message); refresh(); }} />}
    {editingId && <CharacterEditor id={editingId} onClose={() => setEditingId(null)} onChanged={refresh} onCopy={(character) => { setEditingId(null); setSource(character); setAdding(true); }} />}
  </Card>;
}

export default function CharacterManager() {
  const { currentWorkspace } = useOutletContext();
  return currentWorkspace ? <WorkspaceCharacters key={currentWorkspace.id} workspace={currentWorkspace} /> : null;
}
