import React, { useState } from "react";
import { Alert, Button, Checkbox, Input, Radio, Select, Space, Typography } from "antd";
import { createSpecimenObservation, updateSpecimenObservation } from "../../utils/api/taxonomy";
import { parseSpecimenBound, specimenMeasurement } from "../../utils/specimenMeasurement";

const { Text } = Typography;
export const observationBasisLabels = { direct_exam: "Direct examination", publication: "Publication", other: "Other" };
export const observationBasisOptions = [
  { value: "direct_exam", label: observationBasisLabels.direct_exam },
  { value: "publication", label: "Publication — coming later", disabled: true, "aria-disabled": true },
  { value: "other", label: observationBasisLabels.other },
];

export default function SpecimenObservationEditor({ cell, observation, defaultBasis, recorder, onSaved, onCancel, onBusyChange, saving, deleting, deleteAction }) {
  const { specimen, character } = cell;
  const categorical = character.data_type === "categorical";
  const [basis, setBasis] = useState(observation?.observation_basis ?? defaultBasis);
  const [attribution, setAttribution] = useState(observation?.attribution_text ?? "");
  const [notes, setNotes] = useState(observation?.notes ?? "");
  const [states, setStates] = useState(observation?.state_ids ?? []);
  const [measurement, setMeasurement] = useState(() => specimenMeasurement(observation));
  const [error, setError] = useState("");
  const busy = saving || deleting;

  function payload() {
    if (basis !== "direct_exam" && basis !== "other") throw new Error("Choose Direct examination or Other.");
    const source = attribution.trim();
    if (basis === "other" && !source) throw new Error("Enter a source attribution for this observation.");
    const fields = { observation_basis: basis, attribution_text: source || null, notes: notes.trim() ? notes : null };
    if (categorical) {
      if (!states.length || states.some((id) => !character.states.some((state) => state.id === id))) {
        throw new Error("Select at least one state defined for this character.");
      }
      return { ...fields, state_ids: states };
    }
    const initial = specimenMeasurement(observation);
    const min = measurement.min.trim();
    const max = measurement.mode === "range" ? measurement.max.trim() : min;
    if (observation && measurement.mode === initial.mode && min === initial.min && max === initial.max) return fields;
    if (!min && !max) throw new Error("Enter a measurement or at least one range bound.");
    const parsedMin = min ? parseSpecimenBound(min) : null;
    const parsedMax = max ? parseSpecimenBound(max) : null;
    if ((min && !parsedMin) || (max && !parsedMax)) {
      throw new Error("Enter a number within −999999.999999 to 999999.999999, with up to six decimal places.");
    }
    if (parsedMin && parsedMax && parsedMin.millionths > parsedMax.millionths) {
      throw new Error("Minimum must be less than or equal to maximum.");
    }
    if (measurement.mode === "single") return { ...fields, numeric_min: min, numeric_max: min };
    if (!observation || min !== initial.min) fields.numeric_min = min || null;
    if (!observation || max !== initial.max) fields.numeric_max = max || null;
    return fields;
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    let fields;
    try { fields = payload(); }
    catch (failure) { setError(failure.message); return; }
    if (!onBusyChange(true)) return;
    try {
      const saved = observation ? await updateSpecimenObservation(observation.id, fields)
        : await createSpecimenObservation(specimen.id, { character_id: character.id, ...fields });
      onSaved(saved);
    } catch (failure) {
      setError(failure.message || "Could not save the observation. Your entries are ready to retry.");
    } finally {
      onBusyChange(false);
    }
  }

  const unit = character.unit ? ` (${character.unit})` : "";
  return (
    <form onSubmit={save} aria-label={observation ? "Edit observation" : "Add observation"}>
      <Space direction="vertical" size={12} style={{ width: "100%" }}>
        {categorical ? (
          <div>
            <Text strong>Character states</Text>
            <Checkbox.Group aria-label="Character states" value={states} onChange={setStates} disabled={busy} style={{ display: "flex", flexDirection: "column", gap: 6 }}
              options={character.states.map((state) => ({ label: state.name, value: state.id }))} />
            {!character.states.length && <Text type="secondary">Define states for this character in Characters.</Text>}
          </div>
        ) : (
          <>
            <Radio.Group aria-label="Measurement type" disabled={busy} value={measurement.mode} onChange={(event) => setMeasurement({ ...measurement, mode: event.target.value })}
              options={[{ value: "single", label: "Single measurement" }, { value: "range", label: "Range" }]} />
            <div>
              <label htmlFor="observation-min">{measurement.mode === "single" ? `Value${unit}` : `Minimum${unit}`}</label>
              <Input id="observation-min" inputMode="decimal" value={measurement.min} disabled={busy}
                onChange={(event) => setMeasurement({ ...measurement, min: event.target.value })} />
            </div>
            {measurement.mode === "range" && (
              <div>
                <label htmlFor="observation-max">{`Maximum${unit}`}</label>
                <Input id="observation-max" inputMode="decimal" value={measurement.max} disabled={busy}
                  onChange={(event) => setMeasurement({ ...measurement, max: event.target.value })} />
              </div>
            )}
            <Text type="secondary">Enter up to six decimal places. Leave one endpoint blank for a one-sided range.</Text>
          </>
        )}
        <div>
          <label htmlFor="observation-basis">Observation basis</label>
          <Select id="observation-basis" virtual={false} style={{ width: "100%" }} options={observationBasisOptions} value={basis} onChange={setBasis} disabled={busy} />
          <Text type="secondary">Publication entry will be available after the global Phorid.net bibliography is integrated.</Text>
        </div>
        <Text type="secondary">Recorded by {recorder}</Text>
        <div>
          <label htmlFor="observation-attribution">{basis === "other" ? "Source attribution" : "Attribution (optional)"}</label>
          <Input id="observation-attribution" value={attribution} maxLength={255} disabled={busy} onChange={(event) => setAttribution(event.target.value)} />
          {basis === "other" && <Text type="secondary">Use correspondence, collection records, or an observation supplied by another researcher. Literature citations belong in Publication.</Text>}
        </div>
        <div>
          <label htmlFor="observation-notes">Observation notes</label>
          <Input.TextArea id="observation-notes" rows={2} value={notes} disabled={busy} onChange={(event) => setNotes(event.target.value)} />
        </div>
        {error && <Alert type="error" showIcon message={error} />}
        <Space wrap>
          <Button htmlType="submit" type="primary" loading={saving} disabled={deleting}>Save observation</Button>
          <Button disabled={busy} onClick={onCancel}>Cancel</Button>
          {deleteAction}
        </Space>
      </Space>
    </form>
  );
}
