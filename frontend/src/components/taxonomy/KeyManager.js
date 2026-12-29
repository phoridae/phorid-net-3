import React, { useEffect, useState } from "react";
import { Alert, Button, Card, Popconfirm, Space, Spin, Table, Tag, Typography } from "antd";
import { useOutletContext } from "react-router-dom";
import { deleteKeyDraft, fetchIdentificationKeys, fetchKeyDraft } from "../../utils/api/taxonomy";
import KeyDraftEditor from "./KeyDraftEditor";

const { Title } = Typography;

function ExistingDraft({ id, workspace, onSaved, onCancel }) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetchKeyDraft(id, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setDraft(data);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [id, retry]);
  if (draft) return <KeyDraftEditor workspace={workspace} draft={draft} onSaved={onSaved} onCancel={onCancel} />;
  return <Space direction="vertical">
    {error ? <Alert type="error" message={error} action={<Button onClick={() => {
      setError(""); setRetry((value) => value + 1);
    }}>Retry draft</Button>} /> : <Space role="status"><Spin size="small" /> Loading draft…</Space>}
    <Button onClick={onCancel}>Back to keys</Button>
  </Space>;
}

export default function KeyManager() {
  const { currentWorkspace } = useOutletContext() || {};
  const [keys, setKeys] = useState(null);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [editor, setEditor] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchIdentificationKeys({ signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setKeys(data);
    }).catch((error) => {
      if (!controller.signal.aborted) setLoadError(error.message);
    });
    return () => controller.abort();
  }, [reload]);

  function refresh() { setLoadError(""); setKeys(null); setReload((value) => value + 1); }
  function saved(key) { setEditor(null); setNotice(`Draft saved. ${key.name}`); refresh(); }
  async function remove(key) {
    setDeleting(true);
    setActionError("");
    try {
      await deleteKeyDraft(key.id);
      setNotice(`Draft deleted. ${key.name}`);
      refresh();
    } catch (error) { setActionError(error.message); }
    finally { setDeleting(false); }
  }

  if (!currentWorkspace) return null;
  if (editor) {
    const props = { workspace: editor.workspace, onSaved: saved, onCancel: () => setEditor(null) };
    return editor.id ? <ExistingDraft key={editor.id} id={editor.id} {...props} /> : <KeyDraftEditor {...props} />;
  }

  return <Card>
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <Space wrap>
        <Title level={3} style={{ margin: 0 }}>Keys</Title>
        <Button type="primary" disabled={deleting} onClick={() => {
          setNotice(""); setEditor({ workspace: currentWorkspace });
        }}>Create key</Button>
      </Space>
      {notice && <Alert type="success" showIcon message={notice} closable onClose={() => setNotice("")} />}
      {actionError && <Alert type="error" message={actionError} />}
      {loadError && <Alert type="error" message={loadError} action={<Button onClick={refresh}>Retry keys</Button>} />}
      <Table size="small" rowKey="id" dataSource={keys || []} loading={!keys && !loadError}
        pagination={{ pageSize: 15, hideOnSinglePage: true }} scroll={{ x: 680 }} locale={{ emptyText: "No identification keys." }} columns={[
          { title: "Key name", dataIndex: "name" },
          { title: "Status", dataIndex: "status", render: (status) => <Tag>{status === "draft" ? "Draft" : "Published"}</Tag> },
          { title: "Species", dataIndex: "species_count" },
          { title: "Identification characters", dataIndex: "character_count" },
          { title: "Last updated", dataIndex: "updated_at", render: (value) => value ? new Date(value).toLocaleString() : "—" },
          { title: "Actions", key: "actions", render: (_, key) => key.status === "draft" && <Space wrap>
            <Button size="small" disabled={deleting} onClick={() => {
              setNotice(""); setEditor({ id: key.id, workspace: currentWorkspace });
            }}>Edit key</Button>
            <Popconfirm title="Delete draft key?" description="This removes the draft and its key selections."
              okText="Delete draft" onConfirm={() => remove(key)}>
              <Button size="small" danger disabled={deleting}>Delete draft key</Button>
            </Popconfirm>
          </Space> },
        ]} />
    </Space>
  </Card>;
}
