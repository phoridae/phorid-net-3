import React, { useEffect, useRef, useState } from "react";
import { Alert, Form, Input, Modal } from "antd";
import { createTaxonomyWorkspace, updateTaxonomyWorkspace } from "../../utils/api/taxonomy";

export default function WorkspaceEditor({ workspace, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(null);
  const action = workspace ? "Save changes" : "Create workspace";
  useEffect(() => () => request.current?.abort(), []);

  async function save({ name, description }) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError("");
    const values = { name: name.trim(), description: description?.trim() || null };
    const options = { signal: controller.signal };
    try {
      const saved = workspace
        ? await updateTaxonomyWorkspace(workspace.id, values, options)
        : await createTaxonomyWorkspace(values, options);
      if (!controller.signal.aborted) onSaved(saved);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message || "Could not save the workspace. Please try again.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={workspace ? "Edit workspace" : "New workspace"}
      okText={action}
      confirmLoading={saving}
      okButtonProps={{ disabled: saving }}
      onOk={() => form.submit()}
      closable={!saving}
      maskClosable={!saving}
      cancelButtonProps={{ disabled: saving }}
      onCancel={() => { if (!request.current) onClose(); }}
    >
      {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
      <Form form={form} layout="vertical" disabled={saving} initialValues={{ name: workspace?.name || "", description: workspace?.description || "" }} onFinish={save}>
        <Form.Item name="name" label="Name" rules={[{ required: true, whitespace: true, message: "Enter a workspace name." }]}>
          <Input maxLength={255} />
        </Form.Item>
        <Form.Item name="description" label="Description">
          <Input.TextArea rows={3} maxLength={65535} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
