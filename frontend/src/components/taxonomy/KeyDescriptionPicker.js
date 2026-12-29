import React, { useEffect, useState } from "react";
import { Alert, Button, Card, Input, Select, Space, Table, Tag, Typography } from "antd";
import { fetchKeyDescriptionOptions, fetchTaxonomyWorkspaces } from "../../utils/api/taxonomy";
import { sexLabel } from "./DescriptionEvidence";
import { speciesName } from "./SpeciesManager";

const { Text } = Typography;
const sexOptions = [
  { value: "", label: "All sex scopes" },
  ...["general", "female", "male"].map((value) => ({ value, label: sexLabel(value) })),
];

export function KeySpeciesName({ description }) {
  return <Space wrap>
    <Text italic>{speciesName(description)}</Text>
    {description.species_status === "work_in_progress" && <Tag color="orange">Work in progress</Tag>}
  </Space>;
}

export default function KeyDescriptionPicker({ workspace, descriptions, onChoose, disabled }) {
  const [query, setQuery] = useState(() => ({ workspace_id: workspace.id, q: "", sex_scope: "", interpretation_label: "", page: 1 }));
  const [result, setResult] = useState(null);
  const [workspaces, setWorkspaces] = useState({ data: [workspace] });
  const [workspaceRetry, setWorkspaceRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetchTaxonomyWorkspaces({ signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setWorkspaces({ data });
    }).catch((error) => {
      if (!controller.signal.aborted) setWorkspaces((current) => ({ ...current, error: error.message }));
    });
    return () => controller.abort();
  }, [workspaceRetry]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const data = await fetchKeyDescriptionOptions({ ...query, signal: controller.signal });
        if (controller.signal.aborted) return;
        const last = Math.max(1, Math.ceil(data.pagination.total_descriptions / data.pagination.page_size));
        if (query.page > last) setQuery((active) => active === query ? { ...active, page: last } : active);
        else setResult({ query, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ query, error: error.message });
      }
    }
    const timer = setTimeout(load, query.q || query.interpretation_label ? 220 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  const current = result?.query === query ? result : null;
  const selected = new Map(descriptions.map((row) => [row.species_id, row.id]));
  const pagination = current?.data?.pagination;
  function changeFilter(field, value) { setQuery((previous) => ({ ...previous, [field]: value, page: 1 })); }

  return <Card title="Browse saved descriptions">
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <Space wrap>
        <Space direction="vertical" size={4}>
          <label htmlFor="key-description-workspace">Description workspace</label>
          <Select id="key-description-workspace" virtual={false} style={{ minWidth: 215 }}
            value={query.workspace_id} onChange={(value) => changeFilter("workspace_id", value)}
            options={[{ value: "", label: "All workspaces" }, ...workspaces.data.map(({ id, name }) => ({ value: id, label: name }))]} />
        </Space>
        <Input aria-label="Genus or species name" placeholder="Genus or species name" maxLength={200} value={query.q}
          onChange={(event) => changeFilter("q", event.target.value)} />
        <Space direction="vertical" size={4}>
          <label htmlFor="key-description-sex">Sex scope</label>
          <Select id="key-description-sex" virtual={false} style={{ minWidth: 140 }} value={query.sex_scope}
            onChange={(value) => changeFilter("sex_scope", value)} options={sexOptions} />
        </Space>
        <Input aria-label="Filter by interpretation label" placeholder="Interpretation label" maxLength={255} value={query.interpretation_label}
          onChange={(event) => changeFilter("interpretation_label", event.target.value)} />
      </Space>
      {workspaces.error && <Alert type="error" message={workspaces.error}
        action={<Button onClick={() => setWorkspaceRetry((value) => value + 1)}>Retry workspaces</Button>} />}
      {current?.error && <Alert type="error" message={current.error}
        action={<Button onClick={() => setQuery((previous) => ({ ...previous }))}>Retry descriptions</Button>} />}
      <Table size="small" rowKey="id" loading={!current} scroll={{ x: 950 }} dataSource={current?.data?.descriptions || []}
        pagination={pagination && {
          current: query.page, pageSize: pagination.page_size, total: pagination.total_descriptions, showSizeChanger: false,
          hideOnSinglePage: true, onChange: (page) => setQuery((previous) => ({ ...previous, page })),
        }} locale={{ emptyText: "No saved descriptions match these filters." }} columns={[
          { title: "Species", key: "species", render: (_, row) => <Space direction="vertical" size={2}>
            <KeySpeciesName description={row} />
            {row.species_status === "published" && <Text type="secondary">Published species</Text>}
          </Space> },
          { title: "Interpretation", dataIndex: "interpretation_label", render: (label, row) => <>{label || "Unlabelled"} <Text type="secondary">#{row.id}</Text></> },
          { title: "Workspace", dataIndex: "workspace_name" },
          { title: "Sex scope", dataIndex: "sex_scope", render: sexLabel },
          { title: "Specimens examined", dataIndex: "specimens_examined_count" },
          { title: "Characters described", dataIndex: "scored_characters_count" },
          { title: "Selection", key: "select", render: (_, row) => {
            const active = selected.get(row.species_id);
            return <Button size="small" disabled={disabled || active === row.id}
              aria-label={`${active === row.id ? "Selected" : active ? "Replace with" : "Select"} description #${row.id}`}
              onClick={() => onChoose(row)}>{active === row.id ? "Selected" : active ? "Replace selection" : "Select"}</Button>;
          } },
        ]} />
    </Space>
  </Card>;
}
