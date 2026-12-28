import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, Input, Pagination, Select, Space, Table, Tag, Typography } from "antd";
import { addWorkspaceCharacters, fetchCharacterLibrary } from "../../utils/api/taxonomy";

const { Text } = Typography;
const availabilityOptions = [
  { value: "all", label: "All global characters" },
  { value: "available", label: "Available to add" },
  { value: "observed", label: "With observations and available to add" },
];
const emptyOptions = { regions: [], source_workspaces: [] };

export function CharacterValues({ character }) {
  return character.data_type === "numeric_range"
    ? <Text>Numeric range · {character.unit || "Unit unspecified"}</Text>
    : <Space size={[0, 4]} wrap>{character.states.length
      ? character.states.map((state) => <Tag key={state.id} title={state.description || undefined}>{state.name}</Tag>)
      : <Text type="secondary">No states defined</Text>}</Space>;
}

export function characterMembershipNotice({ added_character_ids }) {
  const count = added_character_ids.length;
  if (!count) return "The selected characters are already in this workspace.";
  return `Added ${count} ${count === 1 ? "character" : "characters"} to this workspace.`;
}

export default function CharacterBrowser({ workspaceId, initialFilter = "all", onAdded, onBusyChange }) {
  const [query, setQuery] = useState({ query: "", filter: initialFilter, page: 1 });
  const [result, setResult] = useState(null);
  const [options, setOptions] = useState(emptyOptions);
  const [selected, setSelected] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const submission = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const data = await fetchCharacterLibrary(workspaceId, { ...query, query: query.query.trim(), signal: controller.signal });
        if (controller.signal.aborted) return;
        setOptions({ regions: data.regions, source_workspaces: data.source_workspaces });
        const lastPage = Math.max(1, Math.ceil(data.pagination.total_characters / data.pagination.page_size));
        if (query.page > lastPage) setQuery((active) => active === query ? { ...active, page: lastPage } : active);
        else setResult({ query, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ query, error: error.message });
      }
    }
    const timer = query.query.trim() ? setTimeout(load, 250) : undefined;
    if (timer === undefined) load();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [workspaceId, query]);

  useEffect(() => () => submission.current?.abort(), [workspaceId]);

  const current = result?.query === query ? result : null;
  const characters = current?.data?.characters || [];
  const pagination = current?.data?.pagination;
  const pageIds = characters.filter((character) => !character.in_workspace).map(({ id }) => id);
  const selectedOnPage = pageIds.filter((id) => selected.has(id)).length;
  const allOnPage = pageIds.length > 0 && selectedOnPage === pageIds.length;

  function changeFilter(updates) {
    setQuery((previous) => ({ ...previous, ...updates, page: 1 }));
  }

  function changeSelection(ids, checked) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function addSelected() {
    if (!selected.size || submission.current) return;
    const controller = new AbortController();
    submission.current = controller;
    setSaving(true);
    onBusyChange(true);
    setSaveError("");
    try {
      const added = await addWorkspaceCharacters(workspaceId, [...selected], { signal: controller.signal });
      if (!controller.signal.aborted) onAdded(characterMembershipNotice(added));
    } catch (error) {
      if (!controller.signal.aborted) setSaveError(error.message);
    } finally {
      submission.current = null;
      if (!controller.signal.aborted) {
        setSaving(false);
        onBusyChange(false);
      }
    }
  }

  const columns = [
    { title: <Checkbox aria-label="Select all on this page" checked={allOnPage}
      indeterminate={selectedOnPage > 0 && !allOnPage} disabled={saving || !pageIds.length}
      onChange={(event) => changeSelection(pageIds, event.target.checked)} />, key: "selection", width: 48,
    render: (_, character) => <Checkbox aria-label={`Select ${character.name} (#${character.id})`}
      checked={selected.has(character.id)} disabled={saving || character.in_workspace}
      onChange={(event) => changeSelection([character.id], event.target.checked)} /> },
    { title: "Character", key: "name", render: (_, character) => <>
      <Text strong>{character.name}</Text> <Text type="secondary">#{character.id}</Text>
      {character.description && <div>{character.description}</div>}
    </> },
    { title: "Anatomical region", dataIndex: "anatomical_region", render: (value) => value || "—" },
    { title: "Data type", dataIndex: "data_type", render: (type) => type === "categorical" ? "Categorical" : "Numeric range" },
    { title: "States / unit", key: "values", render: (_, character) => <CharacterValues character={character} /> },
    { title: "Workspace membership", dataIndex: "in_workspace", render: (member) =>
      <Tag color={member ? "green" : undefined}>{member ? "Already in this workspace" : "Available to add"}</Tag> },
    { title: "Workspace specimens with observations", dataIndex: "observed_specimen_count", align: "right" },
  ];

  return (
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <Input aria-label="Search global characters" placeholder="Search name, anatomical region, or description"
        value={query.query} disabled={saving} maxLength={200} onChange={(event) => changeFilter({ query: event.target.value })} />
      <Space wrap size={[12, 8]}>
        <Space direction="vertical" size={4}>
          <label htmlFor="character-availability">Availability</label>
          <Select id="character-availability" value={query.filter} options={availabilityOptions} virtual={false}
            disabled={saving} onChange={(filter) => changeFilter({ filter })} style={{ minWidth: 250 }} />
        </Space>
        <Space direction="vertical" size={4}>
          <label htmlFor="character-region">Anatomical region</label>
          <Select id="character-region" placeholder="All regions" allowClear showSearch optionFilterProp="label"
            value={query.region} virtual={false} disabled={saving} onChange={(region) => changeFilter({ region })}
            options={options.regions.map((region) => ({ value: region, label: region }))} style={{ minWidth: 170 }} />
        </Space>
        <Space direction="vertical" size={4}>
          <label htmlFor="character-source-workspace">Used in workspace</label>
          <Select id="character-source-workspace" placeholder="Any workspace" allowClear showSearch optionFilterProp="label"
            value={query.sourceWorkspaceId} virtual={false} disabled={saving}
            onChange={(sourceWorkspaceId) => changeFilter({ sourceWorkspaceId })}
            options={options.source_workspaces.map(({ id, name }) => ({ value: id, label: name }))} style={{ minWidth: 190 }} />
        </Space>
      </Space>
      <Text type="secondary">Observation counts include each specimen once across the full workspace.</Text>
      {current?.error && <Alert type="error" message={current.error}
        action={<Button onClick={() => setQuery((previous) => ({ ...previous }))}>Retry search</Button>} />}
      <Table size="small" rowKey="id" dataSource={characters} columns={columns} loading={!current}
        pagination={false} scroll={{ x: 950 }} locale={{ emptyText: "No global characters match these filters." }} />
      {pagination && pagination.total_characters > 0 && <Pagination
        current={query.page} pageSize={pagination.page_size} total={pagination.total_characters}
        showSizeChanger={false} disabled={saving} onChange={(page) => setQuery((previous) => ({ ...previous, page }))}
        showTotal={(total, range) => `${range[0]}–${range[1]} of ${total} characters`} />}
      {saveError && <Alert type="error" message={saveError} />}
      <Space wrap>
        <Button type="primary" aria-label="Add selected characters" aria-busy={saving} disabled={!selected.size || saving} onClick={addSelected}>
          {saving ? "Adding characters…" : "Add selected characters"}
        </Button>
        <Text aria-live="polite">{selected.size} selected</Text>
        {selected.size > 0 && <Button disabled={saving} onClick={() => setSelected(new Set())}>Clear selection</Button>}
      </Space>
    </Space>
  );
}
