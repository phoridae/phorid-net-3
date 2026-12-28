import React, { useState } from "react";
import { Button, Card, Descriptions, Empty, Space, Table, Tag, Typography } from "antd";
import { formatSpecimenMeasurement } from "../../utils/specimenMeasurement";
import { speciesName } from "./SpeciesManager";
import {
  PublicationEvidence, Researcher, SpecimenContribution, StateFrequencies, SupportingObservation, Voucher, basisLabel, sexLabel,
} from "./DescriptionEvidence";

const { Title, Text } = Typography;

function savedSynthesis(row) {
  if (row.character.data_type === "categorical") {
    if (!row.states.length) return "No synthesized value";
    const summary = row.categorical_summary;
    const stateIds = new Set(row.states.map(({ id }) => id));
    const frequencies = summary?.state_frequencies || [];
    if (frequencies.length === stateIds.size && frequencies.every(({ state_id }) => stateIds.has(state_id))) {
      return summary.display;
    }
    return row.states.map(({ name }) => name).join(", ");
  }
  if (row.numeric_display && row.numeric_display !== "Unscored") return row.numeric_display;
  if (!row.numeric_range) return "No synthesized value";
  return formatSpecimenMeasurement({
    ...row, numeric_min: row.numeric_range.min, numeric_max: row.numeric_range.max,
  }, row.numeric_range.unit);
}

export default function SavedDescription({ description, onMetadata, onSynthesis, onDuplicate, onDelete }) {
  const [expanded, setExpanded] = useState([]);
  const material = description.specimen_references;
  const columns = [
    { title: "Character", key: "character", render: (_, row) => <>{row.character.name}
      {row.character.anatomical_region && <><br /><Text type="secondary">{row.character.anatomical_region}</Text></>}</> },
    { title: "Saved value", key: "value", render: (_, row) => <>
      {savedSynthesis(row)}
      {row.categorical_summary?.state_frequencies.length > 0 && <>
        <div><Text type="secondary">Linked specimen frequencies</Text></div>
        <StateFrequencies states={row.categorical_summary.state_frequencies} />
      </>}
    </> },
    { title: "Specimens contributing", key: "coverage", render: (_, row) => {
      const contributing = row.categorical_summary?.scored_specimen_count ?? row.numeric_coverage?.scored_specimen_count ?? 0;
      return <SpecimenContribution contributing={contributing} total={material.length} />;
    } },
    { title: "Supporting evidence", key: "evidence", render: (_, row) => {
      const observationCount = row.specimen_evidence.length;
      const publicationCount = row.publication_evidence.length;
      return <Space wrap>
        {observationCount > 0 && <Tag>{observationCount} supporting {observationCount === 1 ? "observation" : "observations"}</Tag>}
        {publicationCount > 0 && <Tag>{publicationCount} {publicationCount === 1 ? "publication" : "publications"}</Tag>}
        {(material.length > 0 || observationCount > 0 || publicationCount > 0 || row.notes) && <Button
          size="small" aria-label={`Review saved observations for ${row.character.name}`} aria-expanded={expanded.includes(row.id)}
          onClick={() => setExpanded((previous) => previous.includes(row.id) ? previous.filter((id) => id !== row.id) : [...previous, row.id])}>
          {expanded.includes(row.id) ? "Hide observations" : "Review observations"}
        </Button>}
      </Space>;
    } },
  ];

  function evidenceFor(row) {
    const linkedSpecimens = new Set(row.specimen_evidence.map(({ specimen_reference_id }) => specimen_reference_id));
    const unlinkedMaterial = material.filter(({ id }) => !linkedSpecimens.has(id));
    return (
      <Space direction="vertical" style={{ width: "100%" }}>
        {row.notes && <Text>{row.notes}</Text>}
        <PublicationEvidence publications={row.publication_evidence} />
        {row.specimen_evidence.map((observation) => <Card size="small" key={observation.id}
          title={<Voucher specimen={observation.specimen_reference} />}>
          <SupportingObservation observation={observation} character={row.character} />
        </Card>)}
        {unlinkedMaterial.length > 0 && <section>
          <Text strong>Specimens with no observation used for this character</Text>
          <ul style={{ marginBottom: 4 }}>
            {unlinkedMaterial.map((specimen) => <li key={specimen.id}><Voucher specimen={specimen} /></li>)}
          </ul>
          <Text type="secondary">The reason is unavailable in the saved record. Edit synthesis to inspect current observations.</Text>
        </section>}
      </Space>
    );
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <Card>
        <Title level={3}>{speciesName(description.species)}</Title>
        {description.interpretation_label && <Title level={4}>{description.interpretation_label}</Title>}
        <Descriptions size="small" column={{ xs: 1, sm: 2 }}>
          <Descriptions.Item label="Workspace">{description.workspace.name}</Descriptions.Item>
          <Descriptions.Item label="Sex scope">{sexLabel(description.sex_scope)}</Descriptions.Item>
          <Descriptions.Item label="Basis">{basisLabel(description.basis)}</Descriptions.Item>
          <Descriptions.Item label="Prepared by"><Researcher uid={description.prepared_by_uid} /></Descriptions.Item>
          {description.remarks && <Descriptions.Item label="Remarks" span={2}><Text style={{ whiteSpace: "pre-wrap" }}>{description.remarks}</Text></Descriptions.Item>}
          {description.diagnosis && <Descriptions.Item label="Diagnosis" span={2}><Text style={{ whiteSpace: "pre-wrap" }}>{description.diagnosis}</Text></Descriptions.Item>}
          {description.attribution_text && <Descriptions.Item label="Attribution" span={2}>{description.attribution_text}</Descriptions.Item>}
        </Descriptions>
        <Space wrap>
          <Button onClick={onMetadata}>Edit metadata</Button>
          <Button onClick={onSynthesis}>Edit synthesis</Button>
          <Button onClick={onDuplicate}>Duplicate description</Button>
          <Button danger onClick={onDelete}>Delete description</Button>
        </Space>
      </Card>
      <Card title={`Material examined (${material.length})`}>
        {material.length ? (
          <ul style={{ marginBottom: 0 }}>
            {material.map((specimen) => <li key={specimen.id}>
              <Voucher specimen={specimen} />
              {specimen.directly_examined && <> · Examined directly</>}
              {specimen.reported_material_examined && <> · Reported material</>}
              {specimen.association_notes && <> · {specimen.association_notes}</>}
              <PublicationEvidence publications={specimen.material_examined_publications} />
            </li>)}
          </ul>
        ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No specimens recorded." />}
      </Card>
      {description.publications.length > 0 && <Card title="Publications">
        <PublicationEvidence publications={description.publications} />
      </Card>}
      <Card title="Synthesized characters">
        <Table rowKey="id" dataSource={description.character_observations} columns={columns} size="small" pagination={false}
          expandable={{ expandedRowKeys: expanded, showExpandColumn: false, expandedRowRender: evidenceFor }} />
      </Card>
    </Space>
  );
}
