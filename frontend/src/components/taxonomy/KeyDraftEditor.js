import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Card, Checkbox, Input, Popover, Select, Space, Spin, Table, Tag, Typography } from "antd";
import { createKeyDraft, previewKeySelection, searchKeySourcePublications, updateKeyDraft } from "../../utils/api/taxonomy";
import { sexLabel } from "./DescriptionEvidence";
import KeyDescriptionPicker, { KeySpeciesName } from "./KeyDescriptionPicker";
import useDebouncedSearch from "./useDebouncedSearch";

const { Paragraph, Text, Title } = Typography;
const origins = [
  { value: "new", label: "New key" },
  { value: "published_adaptation", label: "Adaptation of a published key" },
  { value: "synthesis", label: "Synthesis" },
];
const emptyPreview = { descriptions: [], characters: [] };
const definitionName = (character) => `${character.name} (#${character.id})`;
const speciesWithDataTitle = "Selected species with a saved value for this character, out of all selected species.";
const charactersWithDataTitle = "Selected identification characters with a saved value for this species, out of all selected identification characters.";

function SourcePublication({ publication, onChange, disabled }) {
  const [query, setQuery] = useState("");
  const search = useDebouncedSearch(query, searchKeySourcePublications, { minLength: 0 });
  const options = [...new Map([...(publication ? [publication] : []), ...(search.data || [])].map((row) => [row.id, row])).values()];
  return <>
    <Select id="key-source-publication" allowClear showSearch filterOption={false} virtual={false}
      disabled={disabled} value={publication?.id} loading={search.loading} style={{ width: "100%" }}
      placeholder="Find an existing publication"
      options={options.map((row) => ({ value: row.id, label: row.short_label ? `${row.short_label} · ${row.citation}` : row.citation }))}
      onSearch={setQuery} onChange={(id) => onChange(options.find((row) => row.id === id) || null)} />
    {search.error && <Text type="danger">{search.error}</Text>}
  </>;
}

function CharacterDefinition({ character }) {
  return <Popover trigger={["hover", "focus", "click"]} title={definitionName(character)} content={
    <Space direction="vertical" style={{ maxWidth: 360 }}>
      {character.description && <Text>{character.description}</Text>}
      {character.data_type === "numeric_range" ? <Text>Numeric range · {character.unit || "Unit unspecified"}</Text>
        : character.states.map((state) => <div key={state.id}><Text strong>{state.name}</Text>{state.description && <div>{state.description}</div>}</div>)}
    </Space>
  }><Button size="small" aria-label={`Review definition for ${definitionName(character)}`}>Definition</Button></Popover>;
}

function SelectedDescriptions({ descriptions, remove, disabled }) {
  return <Card title="Selected descriptions">
    <Table size="small" rowKey="id" pagination={false} dataSource={descriptions}
      locale={{ emptyText: "Choose saved descriptions to include species in this key." }} columns={[
        { title: "Species", key: "species", render: (_, row) => <KeySpeciesName description={row} /> },
        { title: "Interpretation", dataIndex: "interpretation_label", render: (label, row) => <>{label || "Unlabelled"} <Text type="secondary">#{row.id}</Text></> },
        { title: "Workspace", dataIndex: "workspace_name" },
        { title: "Sex scope", dataIndex: "sex_scope", render: sexLabel },
        { title: "Action", key: "remove", render: (_, row) => <Button size="small" disabled={disabled}
          aria-label={`Remove description #${row.id}`} onClick={() => remove(row.id)}>Remove</Button> },
      ]} />
  </Card>;
}

function KeyMatrix({ descriptions, selectedCharacters, byDescription, coverage }) {
  return <Card title="Key matrix preview">
    <Paragraph type="secondary">
      Unknown means the description has no saved value for that character. The species remains a possible match when filtering by that character.
    </Paragraph>
    <Table size="small" rowKey="id" pagination={false} dataSource={descriptions}
      scroll={{ x: Math.max(600, 230 + selectedCharacters.length * 155) }}
      locale={{ emptyText: "Select descriptions to preview the key matrix." }} columns={[
        { title: "Species", key: "species", render: (_, row) => <KeySpeciesName description={row} /> },
        ...selectedCharacters.map((character) => ({
          title: <>{definitionName(character)}<br />
            <Text type="secondary" title={speciesWithDataTitle}>{coverage.get(character.id) || 0}/{descriptions.length} species</Text>
          </>,
          key: character.id,
          render: (_, row) => byDescription.get(row.id)?.get(character.id)?.display || <Text type="secondary">Unknown</Text>,
        })),
        { title: "Characters with data", key: "coverage", render: (_, row) =>
          <Text title={charactersWithDataTitle}>
            {selectedCharacters.filter(({ id }) => byDescription.get(row.id)?.has(id)).length}/{selectedCharacters.length}
          </Text> },
      ]} />
  </Card>;
}

export default function KeyDraftEditor({ workspace, draft, onSaved, onCancel }) {
  const [metadata, setMetadata] = useState(() => ({
    name: draft?.key.name || "", description: draft?.key.description || "", origin: draft?.key.origin || "new",
    author_credit: draft?.key.author_credit || "",
  }));
  const [source, setSource] = useState(draft?.source_publication || null);
  const [descriptions, setDescriptions] = useState(draft?.descriptions || []);
  const [characterIds, setCharacterIds] = useState(draft?.character_ids || []);
  const descriptionIds = useMemo(() => descriptions.map(({ id }) => id), [descriptions]);
  const selection = useMemo(() => ({ description_ids: descriptionIds, character_ids: characterIds }), [descriptionIds, characterIds]);
  const initialSelection = useRef(selection);
  const [preview, setPreview] = useState(() => ({ selection, retry: 0, data: draft || emptyPreview }));
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const submitting = useRef(false);

  useEffect(() => {
    if (selection === initialSelection.current && !retry) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewKeySelection(selection, { signal: controller.signal }).then((data) => {
        if (!controller.signal.aborted) setPreview({ selection, retry, data });
      }).catch((error) => {
        if (!controller.signal.aborted) setPreview((previous) => ({ selection, retry, error: error.message, data: previous.data }));
      });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [selection, retry]);

  const current = preview.selection === selection && preview.retry === retry ? preview : null;
  const descriptionsCurrent = preview.selection.description_ids === descriptionIds && !preview.error;
  const characters = preview.data.characters;
  const byDescription = new Map(preview.data.descriptions.map((row) =>
    [row.id, new Map(row.observations.map((observation) => [observation.character_id, observation]))]));
  const coverage = new Map();
  for (const values of byDescription.values()) {
    for (const id of values.keys()) coverage.set(id, (coverage.get(id) || 0) + 1);
  }
  const selectedCharacters = characterIds.map((id) => characters.find((character) => character.id === id)).filter(Boolean);
  const speciesCount = new Set(descriptions.map(({ species_id }) => species_id)).size;
  const duplicateSpecies = speciesCount !== descriptions.length;
  const unknown = speciesCount * characterIds.length - characterIds.reduce((count, id) => count + (coverage.get(id) || 0), 0);
  const emptyCharacters = characterIds.filter((id) => !coverage.has(id)).length;

  function changeMetadata(field, value) {
    setMetadata((previous) => ({ ...previous, [field]: value }));
  }
  function moveCharacter(index, offset) {
    setCharacterIds((previous) => {
      const next = [...previous];
      [next[index], next[index + offset]] = [next[index + offset], next[index]];
      return next;
    });
  }
  async function save() {
    if (submitting.current || !metadata.name.trim() || duplicateSpecies) return;
    submitting.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const body = { ...metadata, ...selection, source_publication_id: source?.id ?? null };
      const key = draft ? await updateKeyDraft(draft.key.id, body) : await createKeyDraft(body);
      onSaved(key);
    } catch (error) {
      setSaveError(error.message);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return <Space direction="vertical" size="middle" style={{ width: "100%" }}>
    <Title level={3}>{draft ? "Edit draft key" : "Create draft key"}</Title>
    <Card title="Key metadata">
      <Space direction="vertical" style={{ width: "100%" }}>
        <label htmlFor="draft-key-name">Key name</label>
        <Input id="draft-key-name" required maxLength={255} value={metadata.name} disabled={saving}
          onChange={(event) => changeMetadata("name", event.target.value)} />
        <label htmlFor="draft-key-description">Description and scope</label>
        <Input.TextArea id="draft-key-description" rows={3} maxLength={65535} value={metadata.description} disabled={saving}
          onChange={(event) => changeMetadata("description", event.target.value)} />
        <label htmlFor="draft-key-origin">Origin</label>
        <Select id="draft-key-origin" virtual={false} style={{ minWidth: 240 }} options={origins} value={metadata.origin}
          disabled={saving} onChange={(value) => changeMetadata("origin", value)} />
        <label htmlFor="draft-key-author">Author credit</label>
        <Input id="draft-key-author" maxLength={255} value={metadata.author_credit} disabled={saving}
          onChange={(event) => changeMetadata("author_credit", event.target.value)} />
        <label htmlFor="key-source-publication">Source publication (optional)</label>
        <SourcePublication publication={source} onChange={setSource} disabled={saving} />
      </Space>
    </Card>
    <SelectedDescriptions descriptions={descriptions} disabled={saving}
      remove={(id) => setDescriptions((previous) => previous.filter((row) => row.id !== id))} />
    {duplicateSpecies && <Alert type="warning" message="Choose one description per species before saving." />}
    <KeyDescriptionPicker workspace={workspace} descriptions={descriptions} disabled={saving} onChoose={(description) =>
      setDescriptions((previous) => [...previous.filter(({ species_id }) => species_id !== description.species_id), description])} />
    {!current && <Space role="status"><Spin size="small" /> Updating key preview…</Space>}
    {current?.error && <Alert type="error" message={current.error} action={<Button onClick={() => setRetry((value) => value + 1)}>Retry preview</Button>} />}
    <Card title="Identification characters">
      <Table size="small" rowKey="id" loading={!current && !descriptionsCurrent} pagination={false} dataSource={[...selectedCharacters, ...characters.filter(({ id }) => !characterIds.includes(id))]}
        locale={{ emptyText: "Characters with saved values appear here after you select descriptions." }} columns={[
          { title: "Include", key: "include", render: (_, character) => <Checkbox
            aria-label={`Include ${definitionName(character)}`} checked={characterIds.includes(character.id)}
            disabled={saving || (!descriptionsCurrent && !characterIds.includes(character.id))}
            onChange={(event) => setCharacterIds((previous) => event.target.checked
              ? [...previous, character.id] : previous.filter((id) => id !== character.id))} /> },
          { title: "Character", key: "name", render: (_, character) => <Space wrap>
            {definitionName(character)} {character.anatomical_region && <Text type="secondary">{character.anatomical_region}</Text>}
            <CharacterDefinition character={character} />
          </Space> },
          { title: "Species with data", key: "coverage", render: (_, character) => descriptionsCurrent ? <>
            <Text title={speciesWithDataTitle}>{coverage.get(character.id) || 0}/{speciesCount}</Text>{" "}
            {!coverage.has(character.id) && <Tag color="orange">No information · review</Tag>}
          </> : "—" },
          { title: "Order", key: "order", render: (_, character) => {
            const index = characterIds.indexOf(character.id);
            if (index === -1) return null;
            return <Space>
              <Button size="small" aria-label={`Move ${definitionName(character)} up`} disabled={saving || index === 0}
                onClick={() => moveCharacter(index, -1)}>↑</Button>
              <Button size="small" aria-label={`Move ${definitionName(character)} down`} disabled={saving || index === characterIds.length - 1}
                onClick={() => moveCharacter(index, 1)}>↓</Button>
            </Space>;
          } },
        ]} />
    </Card>
    {current && !current.error && <KeyMatrix descriptions={descriptions} selectedCharacters={selectedCharacters}
      byDescription={byDescription} coverage={coverage} />}
    <Card title="Draft readiness" size="small">
      <Space wrap>
        <Text>{speciesCount} selected species</Text>
        <Text>{characterIds.length} identification characters</Text>
        <Text>{new Set(descriptions.filter((row) => row.species_status === "work_in_progress").map((row) => row.species_id)).size} work-in-progress species</Text>
        {current && !current.error && !duplicateSpecies && <>
          <Text>{unknown} missing values</Text>
          <Text>{emptyCharacters} characters without information</Text>
        </>}
      </Space>
    </Card>
    {saveError && <Alert type="error" message={saveError} />}
    <Space>
      <Button type="primary" aria-label="Save draft" aria-busy={saving} disabled={saving || !metadata.name.trim() || duplicateSpecies}
        onClick={save}>{saving ? "Saving draft…" : "Save draft"}</Button>
      <Button disabled={saving} onClick={onCancel}>Cancel</Button>
    </Space>
  </Space>;
}
