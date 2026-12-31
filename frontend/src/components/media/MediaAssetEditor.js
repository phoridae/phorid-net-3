import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button, Collapse, Drawer, Form, Input, Modal, Select, Space, Typography } from "antd";
import { createMediaAsset, fetchMediaAsset, fetchMediaAssets, updateMediaAsset } from "../../utils/api/media";
import useDebouncedSearch from "../taxonomy/useDebouncedSearch";
import MediaLoadError from "./MediaLoadError";
import { PublicUseTag } from "./MediaResults";

const { Title } = Typography;
const lengths = {
  title: 255, description: 65535, media_type: 64, media_subtype: 64,
  subject_part: 128, subject_orientation: 64, subject_sex: 32,
  creator: 255, rights_holder: 255, license_uri: 512, rights_statement: 65535, credit_line: 512,
  source_reference: 65535, source_url: 2048, external_media_id: 512, imaging_method: 128,
};
const metadataFields = [...Object.keys(lengths), "date_created", "derived_from_asset_id", "metadata_json"];

function formValues(asset) {
  return {
    ...Object.fromEntries(metadataFields.map((key) => [key, asset?.[key] ?? ""])),
    media_type: asset?.media_type ?? "StillImage",
    derived_from_asset_id: asset?.derived_from_asset_id ?? undefined,
    metadata_json: asset?.metadata_json == null ? "" : JSON.stringify(asset.metadata_json, null, 2),
  };
}

function parseMetadata(raw) {
  if (!raw?.trim()) return null;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("Enter a valid JSON object.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Enter a JSON object.");
  return value;
}

function metadataChanges(values, initial, asset) {
  const changes = {};
  for (const key of metadataFields) {
    const raw = values[key];
    if (raw === initial[key]) continue;
    const normalized = key === "media_type" ? raw?.trim() || "StillImage"
      : key === "title" ? raw.trim() : raw?.trim() ? raw : null;
    const value = key === "metadata_json" ? parseMetadata(normalized) : normalized;
    if (key === "metadata_json" && JSON.stringify(value) === JSON.stringify(asset?.metadata_json ?? null)) continue;
    if (value !== (asset?.[key] ?? null)) changes[key] = value;
  }
  return changes;
}

function TextField({ name, label, wide, multiline, suggestions, ...props }) {
  const listId = useId();
  const Control = multiline ? Input.TextArea : Input;
  const rules = name === "title" ? [{ required: true, whitespace: true, message: "Enter an asset title." }] : undefined;
  return (
    <div className={wide ? "media-editor-field media-editor-field-wide" : "media-editor-field"}>
      <Form.Item name={name} label={label} rules={rules}>
        <Control maxLength={lengths[name]} list={suggestions ? listId : undefined} {...props} />
      </Form.Item>
      {suggestions && <datalist id={listId}>{suggestions.map((value) => <option key={value} value={value} />)}</datalist>}
    </div>
  );
}

function ParentAssetPicker({ value, onChange, id, currentAssetId, ...controlProps }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const selectedId = selected?.value;
  const searchAssets = useCallback((q, { signal }) => fetchMediaAssets({ q, limit: 25, signal }), []);
  const search = useDebouncedSearch(query, searchAssets, { enabled: open, minLength: 0, delay: query ? 350 : 0 });

  useEffect(() => {
    if (!value || value === selectedId) return undefined;
    const controller = new AbortController();
    fetchMediaAsset(value, { signal: controller.signal }).then((asset) => {
      if (!controller.signal.aborted) setSelected({ value, label: asset.title });
    }).catch(() => {});
    return () => controller.abort();
  }, [value, selectedId]);

  const options = (search.data?.assets || []).filter((asset) => asset.id !== currentAssetId)
    .map((asset) => ({ value: asset.id, label: asset.title }));
  if (value && !options.some((option) => option.value === value)) {
    options.unshift(selectedId === value ? selected : { value, label: `Current parent #${value}` });
  }

  return (
    <Select {...controlProps} id={id} value={value} showSearch allowClear filterOption={false} searchValue={query}
      className="media-parent-picker" virtual={false} popupClassName="media-representation-options"
      placeholder="Search media assets" options={options} loading={search.loading}
      notFoundContent={search.error || (search.loading ? "Searching…" : "No matching assets")}
      onSearch={setQuery} onDropdownVisibleChange={(shown) => { setOpen(shown); if (!shown) setQuery(""); }}
      onChange={(next, option) => { setSelected(option || null); onChange?.(next); }}
    />
  );
}

export default function MediaAssetEditor({ asset, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [initial] = useState(() => formValues(asset));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState(null);
  const request = useRef(null);
  const heading = asset ? "Edit metadata" : "Register asset";
  const action = asset ? "Save changes" : "Register asset";

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function close() {
    if (request.current) return;
    if (dirty) setDiscard(true);
    else onClose();
  }

  async function save() {
    if (request.current) return;
    let values;
    try {
      values = metadataChanges(form.getFieldsValue(true), initial, asset);
    } catch (failure) {
      setError(failure);
      return;
    }
    if (asset && !Object.keys(values).length) {
      onClose();
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError(null);
    try {
      const options = { signal: controller.signal };
      const saved = asset ? await updateMediaAsset(asset.id, values, options) : await createMediaAsset(values, options);
      if (!controller.signal.aborted) onSaved(saved);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return (
    <>
      <Drawer open title={heading} aria-label={heading} onClose={close} width="min(1000px, 100%)"
        closable={!saving} maskClosable={!saving} keyboard={!saving && !discard}
        classNames={{ header: "media-drawer-header", body: "media-drawer-body", footer: "media-editor-footer" }}
        footer={<Space wrap><Button disabled={saving} onClick={close}>Cancel</Button>
          <Button type="primary" loading={saving} disabled={saving} onClick={() => form.submit()}>{action}</Button></Space>}>
        {error && <MediaLoadError error={error.message} status={error.status} title="Unable to save the asset" />}
        <Form form={form} initialValues={initial} layout="vertical" disabled={saving}
          className="media-asset-detail media-editor" onFinish={save} onValuesChange={(_, values) => {
            setDirty(metadataFields.some((key) => (values[key] ?? "") !== (initial[key] ?? "")));
          }}>
          <section className="media-detail-section">
            <Title level={4}>General information</Title>
            <div className="media-editor-grid">
              <TextField name="title" label="Title" wide />
              <TextField name="description" label="Description" wide multiline rows={3} />
              <TextField name="media_type" label="Media type" placeholder="StillImage" />
              <TextField name="media_subtype" label="Media subtype" />
              <TextField name="subject_part" label="Subject part" />
              <TextField name="subject_orientation" label="Subject orientation" suggestions={["Dorsal", "Ventral", "Lateral", "Anterior", "Posterior"]} />
              <TextField name="subject_sex" label="Subject sex" suggestions={["Female", "Male", "Unknown"]} />
              <TextField name="date_created" label="Date created" type="date" min="1000-01-01" max="9999-12-31" />
            </div>
          </section>

          <section className="media-detail-section">
            <Title level={4}>Attribution and rights</Title>
            <div className="media-editor-grid">
              <TextField name="creator" label="Creator" />
              <TextField name="rights_holder" label="Rights holder" />
              <TextField name="license_uri" label="License URI" wide multiline autoSize={{ minRows: 1, maxRows: 4 }} />
              <TextField name="rights_statement" label="Rights statement" wide multiline rows={2} />
              <TextField name="credit_line" label="Credit line" wide />
              <Form.Item label="Public-use permission" className="media-editor-field-wide">
                <PublicUseTag status={asset?.public_use_status || "pending"} />
              </Form.Item>
            </div>
          </section>

          <section className="media-detail-section">
            <Title level={4}>Source and provenance</Title>
            <div className="media-editor-grid">
              <TextField name="source_reference" label="Source reference" wide multiline rows={2} />
              <TextField name="source_url" label="Source URL" wide multiline autoSize={{ minRows: 1, maxRows: 4 }} />
              <TextField name="external_media_id" label="External media identifier" wide />
              <Form.Item name="derived_from_asset_id" label="Derived from another media asset" className="media-editor-field-wide">
                <ParentAssetPicker currentAssetId={asset?.id} />
              </Form.Item>
            </div>
          </section>

          <section className="media-detail-section">
            <Collapse className="media-detail-collapse media-admin-collapse" ghost size="small" items={[{
              key: "technical", label: <Title level={4}>Technical information</Title>, forceRender: true,
              children: <div className="media-editor-grid">
                <TextField name="imaging_method" label="Imaging method" wide />
                <Form.Item name="metadata_json" label="Additional metadata (JSON object)" className="media-editor-field-wide"
                  rules={[{ validator: async (_, raw) => { if (raw !== initial.metadata_json) parseMetadata(raw); } }]}>
                  <Input.TextArea rows={4} />
                </Form.Item>
              </div>,
            }]} />
          </section>
        </Form>
      </Drawer>
      <Modal open={discard} title="Discard unsaved changes?" okText="Discard changes" cancelText="Keep editing"
        okButtonProps={{ danger: true }} onOk={onClose} onCancel={() => setDiscard(false)}>
        Your changes to this asset will be lost.
      </Modal>
    </>
  );
}
