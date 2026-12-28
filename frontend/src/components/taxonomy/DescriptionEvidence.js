import React from "react";
import { Descriptions, Input, Select, Space, Typography } from "antd";
import { useAuth } from "../../auth/AuthContext";
import { formatSpecimenMeasurement } from "../../utils/specimenMeasurement";
import { specimenIdentity } from "./SpecimenEditor";
import { observationBasisLabels } from "./SpecimenObservationEditor";
import { speciesName } from "./SpeciesManager";

const { Text } = Typography;
const sexOptions = [
  { value: "general", label: "General" },
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
];
export const sexLabel = (sex) => sexOptions.find(({ value }) => value === sex)?.label || "—";
export const basisLabel = (basis) => ({
  new_observations: "Specimen observations", publication: "Publication", mixed: "Mixed sources",
})[basis] || "Unspecified";

export const descriptionMetadata = (description) => ({
  interpretation_label: description?.interpretation_label || "",
  sex_scope: description?.sex_scope || "general",
  remarks: description?.remarks || "",
});

export function DescriptionFields({ draft, onChange, disabled }) {
  return (
    <Space direction="vertical" style={{ width: "100%" }}>
      <label htmlFor="description-label">Interpretation label</label>
      <Input id="description-label" maxLength={255} disabled={disabled} value={draft.interpretation_label}
        onChange={(event) => onChange({ ...draft, interpretation_label: event.target.value })} />
      <label htmlFor="description-sex">Sex scope</label>
      <Select id="description-sex" options={sexOptions} disabled={disabled} value={draft.sex_scope} style={{ minWidth: 180 }}
        onChange={(sex_scope) => onChange({ ...draft, sex_scope })} />
      <label htmlFor="description-remarks">Remarks</label>
      <Input.TextArea id="description-remarks" rows={3} maxLength={65535} disabled={disabled} value={draft.remarks}
        onChange={(event) => onChange({ ...draft, remarks: event.target.value })} />
    </Space>
  );
}

export function DescriptionSpeciesSelect({ id, species, value, onChange, disabled, all = false }) {
  const options = species.map((item) => ({ value: String(item.id), label: speciesName(item) }));
  if (all) options.unshift({ value: "", label: "All species" });
  return <Select id={id} disabled={disabled} showSearch optionFilterProp="label" virtual={false} style={{ minWidth: 250, maxWidth: "100%" }}
    placeholder="Select a workspace species" value={value ?? undefined} options={options} onChange={onChange} />;
}

export function Researcher({ uid }) {
  const user = useAuth()?.user;
  if (!uid) return "—";
  return user?.uid === uid && user.displayName ? <span title={uid}>{user.displayName}</span> : uid;
}

export function Voucher({ specimen }) {
  const identity = specimenIdentity(specimen);
  return (
    <span>
      {identity}
      {specimen.specimen_label && specimen.specimen_label !== identity && <><br /><Text type="secondary">{specimen.specimen_label}</Text></>}
    </span>
  );
}

export function PublicationEvidence({ publications = [] }) {
  if (!publications.length) return null;
  return (
    <ul style={{ marginBottom: 0 }}>
      {publications.map((item) => <li key={item.id}>{item.citation || item.short_label || `Publication #${item.id}`}
        {item.association_notes && <> · {item.association_notes}</>}
      </li>)}
    </ul>
  );
}

export function SpecimenContribution({ contributing, total }) {
  return <Text title="Specimens contributing a value out of all specimens in the material examined">{contributing}/{total}</Text>;
}

export const hasObservationValue = (observation) =>
  Boolean(observation.states.length || observation.numeric_min != null || observation.numeric_max != null);

export function observationValue(observation, character) {
  if (!hasObservationValue(observation)) return "No recorded value";
  return character.data_type === "categorical" ? observation.states.map(({ name }) => name).join(", ")
    : formatSpecimenMeasurement(observation, character.unit);
}

export function ObservationProvenance({ observation }) {
  return (
    <Descriptions column={2} size="small">
      <Descriptions.Item label="Observation ID">{observation.id}</Descriptions.Item>
      <Descriptions.Item label="Recorded by"><Researcher uid={observation.observed_by_uid} /></Descriptions.Item>
      <Descriptions.Item label="Observation basis">{observationBasisLabels[observation.observation_basis] || "Unspecified"}</Descriptions.Item>
      {observation.source_publication && <Descriptions.Item label="Source">{observation.source_publication.citation || observation.source_publication.short_label}</Descriptions.Item>}
      {observation.attribution_text && <Descriptions.Item label="Attribution">{observation.attribution_text}</Descriptions.Item>}
      {observation.notes && <Descriptions.Item label="Observation notes">{observation.notes}</Descriptions.Item>}
      {observation.association_notes && <Descriptions.Item label="Evidence link notes">{observation.association_notes}</Descriptions.Item>}
    </Descriptions>
  );
}

export function SupportingObservation({ observation, character }) {
  return (
    <Space direction="vertical" size={4}>
      <Text strong>{observationValue(observation, character)}</Text>
      <ObservationProvenance observation={observation} />
    </Space>
  );
}

export function StateFrequencies({ states = [] }) {
  if (!states.length) return null;
  return <ul style={{ paddingLeft: 20, marginBottom: 0 }}>
    {states.map((state) => <li key={state.state_id}>{state.state_name} · {state.specimen_count} {state.specimen_count === 1 ? "specimen" : "specimens"}</li>)}
  </ul>;
}
