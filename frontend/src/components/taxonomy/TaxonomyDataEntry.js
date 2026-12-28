import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Descriptions, Drawer, Empty, Grid, Modal, Pagination, Popconfirm, Popover, Select, Space, Spin, Switch, Table, Tag, Typography } from "antd";
import { useOutletContext } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { deleteSpecimenObservation, fetchWorkspaceSpecimenMatrix } from "../../utils/api/taxonomy";
import { formatSpecimenMeasurement } from "../../utils/specimenMeasurement";
import CharacterBrowser from "./CharacterBrowser";
import { speciesName } from "./SpeciesManager";
import { specimenIdentity } from "./SpecimenEditor";
import SpecimenObservationEditor, { observationBasisLabels, observationBasisOptions } from "./SpecimenObservationEditor";

const { Paragraph, Text, Title } = Typography;
const wrapButton = { height: "auto", maxWidth: "100%", paddingInline: 0, textAlign: "left", whiteSpace: "normal", overflowWrap: "anywhere" };
const observationFilters = [
  { value: "all", label: "All observations" }, { value: "mine", label: "My observations" }, { value: "others", label: "Other researchers" },
];

function isRecorder(observation, user) {
  return !!user?.uid && observation.observed_by_uid === user.uid;
}

function deletionRestriction(observation, user) {
  if (observation.evidence_linked) return "This observation supports a species description and cannot be deleted.";
  if (!observation.observed_by_uid) return "Observations without a recorded researcher are protected from deletion.";
  if (!isRecorder(observation, user)) return "Only the researcher who recorded this observation can delete it.";
  return null;
}

function DeleteObservationAction({ onConfirm, disabled, deleting }) {
  return (
    <Popconfirm
      title="Delete this observation?"
      description="This permanently removes this individual assertion from every workspace. Other observations of this specimen will remain unchanged."
      okText="Permanently delete"
      cancelText="Keep observation"
      okButtonProps={{ danger: true }}
      cancelButtonProps={{ disabled: deleting }}
      onConfirm={onConfirm}
      disabled={disabled}
    >
      <Button danger disabled={disabled} loading={deleting}>Delete observation</Button>
    </Popconfirm>
  );
}

function recorderLabel(observation, user) {
  if (isRecorder(observation, user)) return user.displayName || "You";
  return observation.observed_by_uid ? "Another researcher" : "Unattributed";
}

function compactSource(observation, user) {
  const basis = observationBasisLabels[observation.observation_basis] || "Source unspecified";
  const publication = observation.source_publication;
  const source = observation.observation_basis === "publication" ? publication?.short_label || publication?.citation || observation.attribution_text
    : observation.attribution_text || recorderLabel(observation, user);
  return source ? `${basis} · ${source}` : basis;
}

function observationValue(observation, character, stateNames) {
  if (character.data_type === "categorical") {
    return observation.state_ids.map((id) => stateNames.get(id) ?? `State #${id}`).join(", ") || "Unknown states";
  }
  return formatSpecimenMeasurement(observation, character.unit);
}

function CharacterHeading({ character, duplicateName }) {
  const categorical = character.data_type === "categorical";
  return (
    <Popover
      trigger="click"
      title={character.name}
      content={
        <div style={{ maxWidth: 300, maxHeight: 320, overflow: "auto", overflowWrap: "anywhere" }}>
          <Paragraph type="secondary">Character #{character.id}</Paragraph>
          <Paragraph>{character.description || "No description recorded."}</Paragraph>
          <Paragraph>Anatomical region: {character.anatomical_region || "Unspecified"}</Paragraph>
          {categorical ? (
            <>
              <Text strong>Categorical states</Text>
              {character.states.length ? <ul>{character.states.map((state) => (
                <li key={state.id}>{state.name}{state.description && ` — ${state.description}`}</li>
              ))}</ul> : <div>No states defined.</div>}
            </>
          ) : <Text>Numeric unit: {character.unit || "Unspecified"}</Text>}
        </div>
      }
    >
      <Button type="link" size="small" style={wrapButton}>
        <span>
          {character.name}{!categorical && character.unit && ` (${character.unit})`}
          {duplicateName && <Text type="secondary" style={{ display: "block" }}>#{character.id}</Text>}
        </span>
      </Button>
    </Popover>
  );
}

function observationTime(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : <time dateTime={date.toISOString()}>{date.toLocaleString()}</time>;
}

function ObservationDetails({ observation, character, stateNames, user, onEdit, deleteAction, busy }) {
  const publication = observation.source_publication;
  const restriction = deletionRestriction(observation, user);
  const items = [
    { key: "basis", label: "Observation basis", children: observationBasisLabels[observation.observation_basis] },
    { key: "attribution", label: "Source attribution", children: observation.attribution_text },
    { key: "observer", label: "Recorded by", children: recorderLabel(observation, user) },
    { key: "publication", label: "Source publication", children: publication && (
      <>
        {publication.short_label && <div>{publication.short_label}</div>}
        <div>{publication.citation}</div>
        {publication.doi && <div>DOI {publication.doi}</div>}
        <Text type="secondary">Publication #{publication.id}</Text>
      </>
    ) },
    { key: "notes", label: "Notes", children: observation.notes && <span style={{ whiteSpace: "pre-wrap" }}>{observation.notes}</span> },
    { key: "created", label: "Created", children: observationTime(observation.created_at) },
    { key: "updated", label: "Updated", children: observationTime(observation.updated_at) },
  ].filter(({ children }) => children != null && children !== "");
  return (
    <section style={{ marginBottom: 24, overflowWrap: "anywhere" }}>
      <Title level={5}>Observation #{observation.id}</Title>
      <Paragraph strong>{observationValue(observation, character, stateNames)}</Paragraph>
      <Descriptions size="small" column={1} items={items} />
      {restriction ? <Text type="secondary">{restriction}</Text> : (
        <div style={{ marginTop: 8 }}>
          {observation.observation_basis === "publication" ? deleteAction : <Button size="small" disabled={busy} onClick={onEdit}>Edit observation</Button>}
        </div>
      )}
    </section>
  );
}

function ObservationDrawer({ cell, observations, defaultBasis, user, onSaved, onDeleted, onClose }) {
  const { specimen, character, stateNames } = cell;
  const [editor, setEditor] = useState(() => observations.length ? null : {});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const requestPending = useRef(false);
  const [notice, setNotice] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const busy = saving || deletingId !== null;

  function changeSaving(next) {
    if (next && requestPending.current) return false;
    requestPending.current = next;
    setSaving(next);
    return true;
  }

  function openEditor(observation) {
    setNotice("");
    setDeleteError("");
    setEditor({ observation });
  }

  function saveResult(saved) {
    onSaved(saved);
    setDeleteError("");
    setNotice(editor.observation ? "Observation corrected." : "Observation saved.");
    setEditor(null);
  }

  async function removeObservation(observation) {
    if (requestPending.current || deletionRestriction(observation, user)) return;
    requestPending.current = true;
    setDeletingId(observation.id);
    setNotice("");
    setDeleteError("");
    try {
      await deleteSpecimenObservation(observation.id);
      onDeleted(observation.id);
      setEditor(null);
      setNotice("Observation deleted.");
    } catch (error) {
      setDeleteError(error.message || "Could not delete the observation. Please try again.");
    } finally {
      requestPending.current = false;
      setDeletingId(null);
    }
  }

  function deleteAction(observation) {
    if (!observation || deletionRestriction(observation, user)) return null;
    return <DeleteObservationAction disabled={busy} deleting={deletingId === observation.id} onConfirm={() => removeObservation(observation)} />;
  }

  return (
    <Drawer open title={editor ? (editor.observation ? "Edit observation" : "Add observation") : "Specimen observations"}
      width="min(100vw, 540px)" onClose={onClose} closable={!busy} keyboard={!busy} maskClosable={!busy}>
      <Title level={4}>{specimenIdentity(specimen)}</Title>
      <Paragraph>{character.name} · Character #{character.id}</Paragraph>
      {deleteError && <Alert type="error" showIcon message={deleteError} style={{ marginBottom: 12 }} />}
      {editor ? (
        <SpecimenObservationEditor cell={cell} observation={editor.observation} defaultBasis={defaultBasis} recorder={user?.displayName || "you"}
          onSaved={saveResult} onBusyChange={changeSaving} saving={saving} deleting={deletingId !== null} deleteAction={deleteAction(editor.observation)}
          onCancel={() => { setDeleteError(""); if (observations.length) setEditor(null); else onClose(); }} />
      ) : (
        <>
          <Button type="primary" disabled={busy} onClick={() => openEditor()} style={{ marginBottom: 16 }}>Add observation</Button>
          {notice && <Paragraph role="status">{notice}</Paragraph>}
          {observations.map((observation) => <ObservationDetails key={observation.id} observation={observation}
            character={character} stateNames={stateNames} user={user} busy={busy} onEdit={() => openEditor(observation)}
            deleteAction={observation.observation_basis === "publication" ? deleteAction(observation) : null} />)}
        </>
      )}
    </Drawer>
  );
}

function ScoringMatrix({ matrix, filtered, onOpenCell, observationFilter, showSources, user }) {
  const screens = Grid.useBreakpoint();
  const { specimens, characters } = matrix;
  const cellsBySpecimen = new Map();
  let populated = 0;
  for (const observation of matrix.observations) {
    const { specimen_reference_id: specimenId, character_id: characterId } = observation;
    if (!cellsBySpecimen.has(specimenId)) cellsBySpecimen.set(specimenId, new Map());
    const cells = cellsBySpecimen.get(specimenId);
    if (!cells.has(characterId)) {
      cells.set(characterId, []);
      populated += 1;
    }
    cells.get(characterId).push(observation);
  }
  const possible = specimens.length * characters.length;
  const nameCounts = new Map();
  for (const { name } of characters) nameCounts.set(name, (nameCounts.get(name) || 0) + 1);

  const columns = [{
    key: "specimen",
    title: "Specimen / workspace identification",
    fixed: screens.sm ? "left" : undefined,
    width: 246,
    render: (_, specimen) => {
      const species = specimen.workspace_identification.species;
      return (
        <div style={{ overflowWrap: "anywhere" }}>
          <Text strong>{specimenIdentity(specimen)}</Text> <Text type="secondary">#{specimen.id}</Text>
          <div><Text italic>{speciesName(species)}</Text>{species.species_status === "work_in_progress" && <> <Tag>WIP</Tag></>}</div>
        </div>
      );
    },
  }, ...characters.map((character) => {
    const stateNames = new Map(character.states.map((state) => [state.id, state.name]));
    return {
      key: character.id,
      title: <CharacterHeading character={character} duplicateName={nameCounts.get(character.name) > 1} />,
      width: 172,
      render: (_, specimen) => {
        const observations = cellsBySpecimen.get(specimen.id)?.get(character.id) || [];
        const visible = observations.filter((observation) => observationFilter === "all" ||
          (observationFilter === "mine" ? isRecorder(observation, user) : observation.observed_by_uid && !isRecorder(observation, user)));
        const hidden = observations.length - visible.length;
        const value = visible.length > 1 ? `${visible.length} observations`
          : visible.length ? observationValue(visible[0], character, stateNames) : hidden ? "Observations hidden" : "—";
        const sources = showSources ? [...new Set(visible.map((observation) => compactSource(observation, user)))].join(" / ") : "";
        return (
          <>
            <Button
              style={{ ...wrapButton, width: "100%", minHeight: 24, justifyContent: "flex-start" }}
              type="link"
              size="small"
              title={observations.length ? undefined : "Unscored"}
              aria-label={`${observations.length ? value : "Add observation"} · ${specimenIdentity(specimen)} · Character #${character.id}`}
              onClick={() => onOpenCell({ specimen, character, stateNames })}
            >{value}</Button>
            {hidden > 0 && <div><Text type="secondary">{hidden} hidden</Text></div>}
            {sources && <Text type="secondary" ellipsis={{ tooltip: sources }} style={{ display: "block", fontSize: 12 }}>{sources}</Text>}
          </>
        );
      },
    };
  })];

  const noSpecimens = filtered ? "No specimens are identified as this species in this workspace." : "No specimens have an identification in this workspace.";
  const noCharacters = "No characters are selected in this workspace.";

  return (
    <>
      <Space wrap role="group" aria-label="Displayed scoring totals" size={[16, 4]} style={{ marginBottom: 12 }}>
        <Text>{specimens.length} specimens</Text>
        <Text>{characters.length} characters</Text>
        <Text>{possible} possible cells</Text>
        <Text>{populated} populated cells</Text>
        <Text>{possible - populated} unscored cells</Text>
        <Text>{matrix.observations.length} assertions</Text>
      </Space>
      {!characters.length && specimens.length > 0 && <Paragraph type="secondary">{noCharacters}</Paragraph>}
      {characters.length || specimens.length ? (
        <>
          <Table
            columns={columns}
            dataSource={specimens}
            rowKey="id"
            size="small"
            pagination={false}
            scroll={{ x: 246 + 172 * characters.length }}
            locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={noSpecimens} /> }}
          />
          {possible > 0 && <Paragraph type="secondary" style={{ marginTop: 8 }}>— No specimen observation recorded.</Paragraph>}
        </>
      ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`${noSpecimens} ${noCharacters}`} />}
    </>
  );
}

function WorkspaceDataEntry({ workspaceId, user, defaultBasis, setDefaultBasis }) {
  const [query, setQuery] = useState({ speciesId: undefined, page: 1 });
  const [response, setResponse] = useState(null);
  const [species, setSpecies] = useState([]);
  const [cell, setCell] = useState(null);
  const [observationFilter, setObservationFilter] = useState("all");
  const [showSources, setShowSources] = useState(false);
  const [discoveringCharacters, setDiscoveringCharacters] = useState(false);
  const [addingCharacters, setAddingCharacters] = useState(false);
  const [characterNotice, setCharacterNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const data = await fetchWorkspaceSpecimenMatrix(workspaceId, { ...query, signal: controller.signal });
        if (controller.signal.aborted) return;
        setSpecies(data.species);
        const lastPage = Math.max(1, Math.ceil(data.pagination.total_specimens / data.pagination.page_size));
        if (query.page > lastPage) setQuery((active) => active === query ? { ...active, page: lastPage } : active);
        else setResponse({ query, data });
      } catch (error) {
        if (!controller.signal.aborted) setResponse({ query, error: error.message || "Could not load specimen scoring." });
      }
    }
    load();
    return () => controller.abort();
  }, [workspaceId, query]);

  const current = response?.query === query ? response : null;
  const pagination = response?.query.speciesId === query.speciesId ? response?.data?.pagination : null;
  const cellObservations = cell && current?.data?.observations.filter((observation) =>
    observation.specimen_reference_id === cell.specimen.id && observation.character_id === cell.character.id);
  function changeQuery(next) {
    setCell(null);
    setQuery(next);
  }

  function applySavedObservation(saved) {
    const record = { ...saved, state_ids: saved.states.map((state) => state.id) };
    setResponse((previous) => {
      if (previous?.query !== query || !previous.data) return previous;
      const observations = previous.data.observations;
      const exists = observations.some(({ id }) => id === record.id);
      return { ...previous, data: { ...previous.data, observations: exists
        ? observations.map((item) => item.id === record.id ? { ...item, ...record } : item)
        : [...observations, record] } };
    });
  }

  function applyDeletedObservation(id) {
    setResponse((previous) => {
      if (previous?.query !== query || !previous.data) return previous;
      return { ...previous, data: { ...previous.data, observations: previous.data.observations.filter((observation) => observation.id !== id) } };
    });
  }

  return (
    <Card>
      <Title level={3}>Data Entry</Title>
      <Space wrap size={16} align="baseline">
        <Title level={4}>Specimen scoring</Title>
        <Button onClick={() => setDiscoveringCharacters(true)}>Discover existing characters</Button>
        <Text type="secondary">Literature digitization planned</Text>
      </Space>
      <Space wrap style={{ display: "flex", marginBottom: 12 }}>
        <label htmlFor="matrix-species">Species</label>
        <Select
          id="matrix-species"
          virtual={false}
          showSearch
          optionFilterProp="label"
          style={{ width: "min(260px, 66vw)" }}
          value={query.speciesId ?? "all"}
          onChange={(value) => changeQuery({ speciesId: value === "all" ? undefined : value, page: 1 })}
          options={[
            { value: "all", label: "All species" },
            ...species.map((item) => ({ value: item.id, label: `${speciesName(item)}${item.species_status === "work_in_progress" ? " (WIP)" : ""}` })),
          ]}
        />
      </Space>
      <Space wrap size={[16, 8]} style={{ display: "flex", marginBottom: 8 }}>
        <Space wrap>
          <label htmlFor="default-observation-basis">Default observation basis</label>
          <Select id="default-observation-basis" virtual={false} style={{ width: 190 }} value={defaultBasis} options={observationBasisOptions} onChange={setDefaultBasis} />
        </Space>
        <Space wrap>
          <label htmlFor="observation-display-filter">Observation display</label>
          <Select id="observation-display-filter" virtual={false} style={{ width: 160 }} value={observationFilter} options={observationFilters} onChange={setObservationFilter} />
        </Space>
        <Space>
          <Switch id="show-observation-sources" aria-label="Show observation sources" checked={showSources} onChange={setShowSources} size="small" />
          <label htmlFor="show-observation-sources">Show observation sources</label>
        </Space>
      </Space>
      <Paragraph type="secondary">Publication entry will be available after the global Phorid.net bibliography is integrated.</Paragraph>
      {characterNotice && <Alert type="success" showIcon message={characterNotice} closable onClose={() => setCharacterNotice("")} />}
      {current?.data && <Paragraph type="secondary">Totals cover this specimen page. Observation display filters use the recorder’s account and affect cell previews only.</Paragraph>}
      {!current && <div role="status"><Spin size="small" /> Loading specimen scoring matrix…</div>}
      {current?.error && <Alert type="error" showIcon message={current.error} action={<Button onClick={() => changeQuery({ ...query })}>Retry</Button>} />}
      {current?.data && <ScoringMatrix matrix={current.data} filtered={!!query.speciesId} onOpenCell={setCell}
        observationFilter={observationFilter} showSources={showSources} user={user} />}
      {pagination && (
        <Pagination
          size="small"
          style={{ marginTop: 12 }}
          current={query.page}
          pageSize={pagination.page_size}
          total={pagination.total_specimens}
          showSizeChanger={false}
          hideOnSinglePage
          showTotal={(total, range) => `${range[0]}–${range[1]} of ${total} specimens`}
          onChange={(page) => changeQuery({ ...query, page })}
        />
      )}
      {cell && cellObservations && <ObservationDrawer key={`${cell.specimen.id}:${cell.character.id}`} cell={cell} observations={cellObservations}
        defaultBasis={defaultBasis} user={user} onSaved={applySavedObservation} onDeleted={applyDeletedObservation} onClose={() => setCell(null)} />}
      {discoveringCharacters && <Modal open title="Browse existing characters" footer={null} width={1100}
        closable={!addingCharacters} maskClosable={!addingCharacters} onCancel={() => { if (!addingCharacters) setDiscoveringCharacters(false); }}>
        <CharacterBrowser workspaceId={workspaceId} initialFilter="observed" onBusyChange={setAddingCharacters} onAdded={(message) => {
          setDiscoveringCharacters(false);
          setCharacterNotice(message);
          setCell(null);
          setQuery((active) => ({ ...active }));
        }} />
      </Modal>}
    </Card>
  );
}

export default function TaxonomyDataEntry() {
  const { currentWorkspace } = useOutletContext() || {};
  const { user } = useAuth() || {};
  const [defaultBasis, setDefaultBasis] = useState("direct_exam");
  const workspaceId = currentWorkspace?.id;
  return workspaceId ? <WorkspaceDataEntry key={workspaceId} workspaceId={workspaceId} user={user} defaultBasis={defaultBasis} setDefaultBasis={setDefaultBasis} /> : null;
}
