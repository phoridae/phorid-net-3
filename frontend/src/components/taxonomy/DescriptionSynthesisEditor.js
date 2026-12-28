import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Card, Checkbox, Empty, Radio, Space, Spin, Table, Tag, Typography } from "antd";
import { createSpeciesDescription, fetchDescriptionCandidates, previewDescriptionSynthesis, updateDescriptionSynthesis } from "../../utils/api/taxonomy";
import { specimenIdentity } from "./SpecimenEditor";
import {
  DescriptionFields, DescriptionSpeciesSelect, ObservationProvenance, SpecimenContribution, StateFrequencies,
  SupportingObservation, Voucher, descriptionMetadata, hasObservationValue, observationValue,
} from "./DescriptionEvidence";

const { Text, Title } = Typography;
const pairKey = (specimenId, characterId) => `${specimenId}:${characterId}`;
const EXCLUDE = "exclude";
const synthesisErrorMessage = (error) => error.message.replace(/\bassertion(s?)\b/g, "observation$1");

export default function DescriptionSynthesisEditor({ workspace, species, saved, onSaved, onCancel }) {
  const [speciesId, setSpeciesId] = useState(saved?.species.id ?? null);
  const [metadata, setMetadata] = useState(descriptionMetadata);
  const [busy, setBusy] = useState(false);

  return (
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <Title level={3}>{saved ? "Edit synthesis" : "New description"}</Title>
      <Card title="Description information">
        {saved ? (
          <Text>Adding a specimen uses its single eligible observations. For specimens already in the saved material, choose any additional observations you want to use.</Text>
        ) : (
          <Space direction="vertical" style={{ width: "100%" }}>
            <label htmlFor="description-species">Species</label>
            <DescriptionSpeciesSelect id="description-species" species={species} value={speciesId} onChange={setSpeciesId} disabled={busy} />
            <DescriptionFields draft={metadata} onChange={setMetadata} disabled={busy} />
            <Text type="secondary">Literature-based description creation is planned.</Text>
          </Space>
        )}
      </Card>
      {saved && ["publication", "mixed"].includes(saved.basis) && <Alert showIcon type="warning"
        message="Saving a synthesis recalculates character values from the specimen observations you select." />}
      {speciesId && <CandidateEditor key={speciesId} workspaceId={workspace.id} speciesId={speciesId}
        saved={saved} metadata={metadata} onSaved={onSaved} onBusy={setBusy} onCancel={onCancel} />}
      {!speciesId && <Button onClick={onCancel}>Cancel</Button>}
    </Space>
  );
}

function CandidateEditor({ workspaceId, speciesId, saved, metadata, onSaved, onBusy, onCancel }) {
  const [candidates, setCandidates] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchDescriptionCandidates(workspaceId, speciesId, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setCandidates(data);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [workspaceId, speciesId, retry]);

  if (error) return <Space direction="vertical">
    <Alert showIcon type="error" message={error} />
    <Space><Button onClick={() => { setError(""); setRetry(retry + 1); }}>Retry loading candidates</Button>
      <Button onClick={onCancel}>Cancel</Button></Space>
  </Space>;
  if (!candidates) return <Space><Spin /><Text>Loading synthesis candidates…</Text><Button onClick={onCancel}>Cancel</Button></Space>;
  return <SynthesisSelection {...{ candidates, saved, metadata, workspaceId, speciesId, onSaved, onBusy, onCancel }} />;
}

function withHistorical(eligible, historical) {
  const ids = new Set(eligible.map(({ id }) => id));
  return [...eligible, ...historical.filter(({ id }) => !ids.has(id)).map((item) => ({ ...item, unavailable: true }))];
}

function groupAssertions(observations) {
  const groups = new Map();
  for (const observation of observations) {
    const key = pairKey(observation.specimen_reference_id, observation.character_id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(observation);
  }
  return groups;
}

function synthesisRequest(specimens, characters, assertions, historical, choices, savedMaterialIds) {
  const evidence = [];
  const unresolved = new Set();
  for (const specimen_reference_id of specimens) {
    for (const character_id of characters) {
      const key = pairKey(specimen_reference_id, character_id);
      let choice = choices.get(key);
      if (choice === undefined && savedMaterialIds.has(specimen_reference_id)) {
        const linked = historical.get(key) || [];
        if (linked.length === 1 && assertions.get(key)?.some(({ id }) => id === linked[0].id)) choice = linked[0].id;
        else {
          choice = null;
          if (linked.length) unresolved.add(key);
        }
      }
      if (choice !== undefined) evidence.push({ specimen_reference_id, character_id, specimen_observation_id: choice });
    }
  }
  return {
    payload: { specimen_reference_ids: [...specimens], character_ids: [...characters], evidence },
    unresolved,
  };
}

function SynthesisSelection({ candidates, saved, metadata, workspaceId, speciesId, onSaved, onBusy, onCancel }) {
  const savedSpecimens = saved?.specimen_references;
  const savedScores = saved?.character_observations;
  const savedMaterialIds = useMemo(() => new Set(savedSpecimens?.map(({ id }) => id)), [savedSpecimens]);
  const specimens = useMemo(() => withHistorical(candidates.specimens, savedSpecimens || []), [candidates, savedSpecimens]);
  const characters = useMemo(() => withHistorical(candidates.characters, savedScores?.map(({ character }) => character) || []), [candidates, savedScores]);
  const assertions = useMemo(() => groupAssertions(candidates.observations), [candidates]);
  const historical = useMemo(() => groupAssertions(savedScores?.flatMap(({ specimen_evidence }) => specimen_evidence) || []), [savedScores]);
  const [selectedSpecimens, setSpecimens] = useState(() => new Set((savedSpecimens || specimens).map(({ id }) => id)));
  const [selectedCharacters, setCharacters] = useState(() => new Set(savedScores ? savedScores.map(({ character }) => character.id) : characters.map(({ id }) => id)));
  const [choices, setChoices] = useState(() => new Map());
  const [expanded, setExpanded] = useState([]);
  const [preview, setPreview] = useState(null);
  const [previewRetry, setPreviewRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const write = useRef(false);
  const historicalSelection = specimens.some((item) => item.unavailable && selectedSpecimens.has(item.id))
    || characters.some((item) => item.unavailable && selectedCharacters.has(item.id));
  const request = useMemo(() => ({
    ...synthesisRequest(selectedSpecimens, selectedCharacters, assertions, historical, choices, savedMaterialIds),
    attempt: previewRetry,
  }), [selectedSpecimens, selectedCharacters, assertions, historical, choices, savedMaterialIds, previewRetry]);
  const current = preview?.request === request && !historicalSelection ? preview : null;
  const scores = new Map((current?.data?.characters || []).map((score) => [score.character.id, score]));
  const competingCharacters = new Set(current?.data?.unresolved_competing_assertions.map(({ character_id }) => character_id));
  const invalid = new Set(current?.data?.invalid_numeric_ranges.map(({ character_id }) => character_id));
  const unavailableCharacters = new Set([...request.unresolved].map((key) => historical.get(key)[0].character_id));
  const needsReview = new Set([...competingCharacters, ...unavailableCharacters]);
  const canSave = current?.data?.can_save && !request.unresolved.size && !saving;
  const saveLabel = saved ? "Save synthesis" : "Save description";
  const characterNames = new Map();
  for (const { name } of characters) characterNames.set(name, (characterNames.get(name) || 0) + 1);
  const characterLabel = ({ id, name }) => characterNames.get(name) > 1 ? `${name} (#${id})` : name;

  useEffect(() => {
    if (historicalSelection) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewDescriptionSynthesis(workspaceId, speciesId, request.payload, { signal: controller.signal }).then((data) => {
        if (!controller.signal.aborted) setPreview({ request, data });
      }).catch((failure) => {
        if (!controller.signal.aborted) setPreview({ request, error: synthesisErrorMessage(failure) });
      });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [workspaceId, speciesId, request, historicalSelection]);

  async function save() {
    if (write.current || !canSave) return;
    write.current = true;
    setSaving(true);
    onBusy(true);
    setSaveError("");
    try {
      const response = saved
        ? await updateDescriptionSynthesis(workspaceId, speciesId, saved.id, request.payload)
        : await createSpeciesDescription(workspaceId, speciesId, { ...request.payload, ...metadata });
      onSaved(response.description.id, saved ? "Synthesis saved." : "Description created.");
    } catch (failure) {
      setSaveError(synthesisErrorMessage(failure));
    } finally {
      write.current = false;
      onBusy(false);
      setSaving(false);
    }
  }

  function chooseEvidence(key, value) {
    setChoices((previous) => new Map(previous).set(key, value === EXCLUDE ? null : value));
  }

  const charactersWithValues = new Map();
  for (const observation of candidates.observations) {
    if (hasObservationValue(observation)) {
      if (!charactersWithValues.has(observation.specimen_reference_id)) charactersWithValues.set(observation.specimen_reference_id, new Set());
      charactersWithValues.get(observation.specimen_reference_id).add(observation.character_id);
    }
  }

  function toggle(setSelection, id, checked) {
    setSelection((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function selectionActions(items, setSelection, kind) {
    return <Space wrap>
      <Button disabled={saving || !items.some((item) => !item.unavailable)} onClick={() =>
        setSelection((previous) => new Set(items.filter((item) => !item.unavailable || previous.has(item.id)).map(({ id }) => id)))}>
        Select all {kind}
      </Button>
      <Button disabled={saving} onClick={() => setSelection(new Set())}>Clear selected {kind}</Button>
    </Space>;
  }

  function observationsFor(character) {
    const activeCharacter = selectedCharacters.has(character.id) && !character.unavailable;
    const explicit = new Map(request.payload.evidence.filter((row) => row.character_id === character.id)
      .map((row) => [row.specimen_reference_id, row.specimen_observation_id]));
    if (!selectedSpecimens.size) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Select specimens to review their observations." />;
    return (
      <Space direction="vertical" style={{ width: "100%" }} size="middle">
        {specimens.filter((specimen) => selectedSpecimens.has(specimen.id)).map((specimen) => {
          const key = pairKey(specimen.id, character.id);
          const available = assertions.get(key) || [];
          const linked = historical.get(key) || [];
          const active = activeCharacter && !specimen.unavailable;
          const resolving = request.unresolved.has(key);
          let value;
          if (!resolving && active) {
            if (explicit.has(specimen.id)) value = explicit.get(specimen.id) ?? EXCLUDE;
            else if (available.length === 1) value = available[0].id;
          }
          const unavailable = linked.filter(({ id }) => !available.some((observation) => observation.id === id));
          return (
            <Card key={specimen.id} size="small" title={<Voucher specimen={specimen} />}>
              {resolving && <Alert showIcon type="warning"
                message="Review the saved observations for this specimen. Choose one eligible observation or leave this specimen out for this character." />}
              {available.length > 1 && active && value === undefined && !resolving && <Tag color="orange">Competing observations</Tag>}
              {!active && <Text type="secondary">This pair is outside the current synthesis selection.</Text>}
              {!available.length && !unavailable.length && <Text type="secondary">No specimen observations are available.</Text>}
              {value === EXCLUDE && !choices.has(key) && available.length > 0 && <div>
                <Text type="secondary">No observation from this specimen was used for this character in the saved description.</Text>
              </div>}
              {unavailable.map((observation) => <div key={observation.id}>
                <Tag color="orange">Saved observation unavailable for synthesis</Tag>
                <SupportingObservation observation={observation} character={character} />
              </div>)}
              {(active || available.length > 0) && (
                <Radio.Group role="radiogroup" name={`evidence-${key}`}
                  aria-label={`Observations for ${characterLabel(character)} on ${specimenIdentity(specimen)}`}
                  disabled={!active || saving} value={value} onChange={(event) => chooseEvidence(key, event.target.value)}>
                  <Space direction="vertical">
                    {available.map((observation) => {
                      const detailsId = `observation-details-${observation.id}`;
                      return <div key={observation.id}>
                        <Radio value={observation.id} aria-describedby={detailsId}>
                          <Text strong>{observationValue(observation, character)}</Text>
                        </Radio>
                        <div id={detailsId} style={{ paddingLeft: 24 }}>
                          {linked.some(({ id }) => id === observation.id) && <Tag>Used in saved description</Tag>}
                          <ObservationProvenance observation={observation} />
                        </div>
                      </div>;
                    })}
                    <Radio value={EXCLUDE}>Do not use this specimen's observation</Radio>
                  </Space>
                </Radio.Group>
              )}
            </Card>
          );
        })}
      </Space>
    );
  }

  const columns = [
    { title: "Include", key: "include", width: 85, render: (_, row) => <Checkbox
      aria-label={`Include character ${characterLabel(row)}`} checked={selectedCharacters.has(row.id)}
      disabled={saving || (row.unavailable && !selectedCharacters.has(row.id))}
      onChange={(event) => toggle(setCharacters, row.id, event.target.checked)} /> },
    { title: "Character", key: "character", render: (_, row) => <>
      {characterLabel(row)} {row.unavailable && <Tag color="orange">Outside workspace</Tag>}
      {row.anatomical_region && <><br /><Text type="secondary">{row.anatomical_region}</Text></>}
    </> },
    { title: "Proposed synthesis", key: "synthesis", render: (_, row) => {
      if (!selectedCharacters.has(row.id)) return <Text type="secondary">Character excluded</Text>;
      if (row.unavailable) return <Text type="warning">Character unavailable</Text>;
      if (competingCharacters.has(row.id)) return <Text type="warning">Competing observations — selection required</Text>;
      if (unavailableCharacters.has(row.id)) return <Text type="warning">Saved observations — review required</Text>;
      const score = scores.get(row.id);
      if (!score) return "—";
      if (invalid.has(row.id)) return <Text type="danger">Invalid range</Text>;
      if (score.scored_specimen_count > 0) return <>{score.display}<StateFrequencies states={score.state_frequencies} /></>;
      if (score.evidence.length > 0) return <Text type="secondary">Selected observations have no recorded value</Text>;
      const available = [...selectedSpecimens].some((id) => assertions.has(pairKey(id, row.id)));
      return <Text type="secondary">{available ? "No observations selected" : "No observations available"}</Text>;
    } },
    { title: "Specimens contributing", key: "coverage", render: (_, row) => {
      const score = scores.get(row.id);
      return score ? <SpecimenContribution contributing={score.scored_specimen_count} total={score.selected_specimen_count} /> : "—";
    } },
    { title: "Observations", key: "observations", render: (_, row) => <Button size="small" aria-expanded={expanded.includes(row.id)}
      aria-label={`Review observations for ${characterLabel(row)}`}
      onClick={() => setExpanded((previous) => previous.includes(row.id) ? previous.filter((id) => id !== row.id) : [...previous, row.id])}>
      {expanded.includes(row.id) ? "Hide observations" : "Review observations"}
    </Button> },
  ];

  return (
    <>
      <Card title={`Specimens examined (${selectedSpecimens.size} selected)`}>
        <Space direction="vertical" style={{ width: "100%" }}>
          {selectionActions(specimens, setSpecimens, "specimens")}
          <Table size="small" rowKey="id" pagination={false} dataSource={specimens} columns={[
            { title: "Include", key: "include", width: 85, render: (_, row) => <Checkbox
              aria-label={`Include specimen ${specimenIdentity(row)}`} checked={selectedSpecimens.has(row.id)}
              disabled={saving || (row.unavailable && !selectedSpecimens.has(row.id))}
              onChange={(event) => toggle(setSpecimens, row.id, event.target.checked)} /> },
            { title: "Voucher", key: "voucher", render: (_, row) => <><Voucher specimen={row} />
              {row.unavailable && <Tag color="orange">No longer identified as this species here</Tag>}</> },
            { title: "Characters with recorded values", key: "available", render: (_, row) => row.unavailable ? "—" : charactersWithValues.get(row.id)?.size || 0 },
          ]} />
        </Space>
      </Card>
      <Card title={`Character selection and synthesis (${selectedCharacters.size} included)`}>
        <Space direction="vertical" style={{ width: "100%" }}>
          {selectionActions(characters, setCharacters, "characters")}
          {historicalSelection && <Alert showIcon type="warning"
            message="Deselect unavailable specimens or characters to preview and save. The saved description retains them until you save a new synthesis." />}
          {!historicalSelection && !current && <Space><Spin size="small" /><Text>Updating synthesis preview…</Text></Space>}
          {current?.error && <Alert showIcon type="error" message={current.error}
            action={<Button size="small" onClick={() => setPreviewRetry(previewRetry + 1)}>Retry preview</Button>} />}
          {needsReview.size > 0 && <Alert showIcon type="warning"
            message={competingCharacters.size ? "Resolve competing observations before saving." : "Review saved observations before saving."}
            action={<Button size="small" onClick={() => setExpanded([...needsReview])}>Show observations needing review</Button>} />}
          {invalid.size > 0 && <Alert showIcon type="error" message="Change the selected observations to resolve crossed numeric bounds." />}
          <Table size="small" rowKey="id" columns={columns} dataSource={characters} pagination={false} scroll={{ x: 750 }}
            expandable={{ expandedRowKeys: expanded, showExpandColumn: false, expandedRowRender: observationsFor }} />
        </Space>
      </Card>
      {saveError && <Alert showIcon type="error" message={saveError} />}
      <Space>
        <Button type="primary" aria-label={saveLabel} aria-busy={saving} loading={saving} disabled={!canSave} onClick={save}>{saveLabel}</Button>
        <Button disabled={saving} onClick={onCancel}>Cancel</Button>
      </Space>
    </>
  );
}
