import React, { useEffect, useState } from "react";
import { Alert, Collapse, Drawer, Select, Spin, Tag, Typography } from "antd";
import { fetchMediaAsset } from "../../utils/api/media";
import { ScientificName } from "./MediaAssociationBadges";
import MediaLoadError from "./MediaLoadError";
import MediaPreview from "./MediaPreview";
import { AvailabilityTag, PublicUseTag } from "./MediaResults";
import { displayText, fileLabel, fileRoleLabels, httpUrl, noFileLabel, publicHostingWarning, repositoryLabels, specimenLabel } from "./mediaPresentation";

const { Title, Text } = Typography;

function Fields({ entries }) {
  const fields = entries.map(([label, value, wide]) => [label, displayText(value), wide])
    .filter(([, value]) => value != null && value !== "");
  return fields.length ? (
    <dl className="media-detail-fields">
      {fields.map(([label, value, wide]) => (
        <div key={label} className={wide ? "media-detail-field media-detail-field-wide" : "media-detail-field"}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  ) : null;
}

function ExternalReference({ value }) {
  const url = httpUrl(value);
  return url ? <a href={url.href} target="_blank" rel="noreferrer">{value}</a> : value;
}

function associationGroups(asset) {
  return [
    {
      label: "Specimens", rows: asset.specimens || [],
      id: (row) => row.specimen_reference_id,
      name: (row) => specimenLabel(row) || "Unlabeled specimen",
      context: (row) => (
        <>
          <Fields entries={[["GBIF occurrence", row.gbif_occurrence_key]]} />
          {row.workspace_identifications?.length > 0 && (
            <div className="media-identifications">
              <Text type="secondary">Workspace identifications</Text>
              <ul>
                {row.workspace_identifications.map((identification) => (
                  <li key={identification.workspace_id}>{identification.workspace_name} · <ScientificName name={identification.species_name} /></li>
                ))}
              </ul>
            </div>
          )}
        </>
      ),
    },
    {
      label: "Taxa", rows: asset.taxa || [], id: (row) => row.id,
      name: (row) => <ScientificName name={row.scientific_name} rank={row.taxon_rank} />,
      context: (row) => <Fields entries={[
        ["Rank", row.taxon_rank], ["GBIF taxon key", row.gbif_taxon_key], ["COL XR key", row.col_xr_key],
        ["Local species ID", row.species_id], ["Notes", row.notes, true],
      ]} />,
    },
    { label: "Characters", rows: asset.characters || [], id: (row) => row.character_id, name: (row) => row.character_name },
    {
      label: "Character states", rows: asset.character_states || [], id: (row) => row.character_state_id,
      name: (row) => `${row.character_name} — ${row.state_name}`,
    },
    {
      label: "Species descriptions", rows: asset.descriptions || [], id: (row) => row.description_id,
      name: (row) => <ScientificName name={row.species_name} />,
      context: (row) => <Fields entries={[
        ["Workspace", row.workspace_name], ["Interpretation", row.interpretation_label], ["Sex scope", row.sex_scope],
      ]} />,
    },
  ];
}

function ScientificAssociations({ asset }) {
  const groups = associationGroups(asset);
  const empty = groups.filter(({ rows }) => !rows.length);
  return (
    <section className="media-detail-section">
      <Title level={4}>Scientific associations</Title>
      {groups.filter(({ rows }) => rows.length).map(({ label, rows, id, name, context }) => {
        return (
          <div className="media-association-group" key={label}>
            <Title level={5}>{label}</Title>
            <ul className="media-detail-list">
              {rows.map((row) => (
                <li key={id(row)}>
                  <Text strong>{name(row)}</Text>
                  {context?.(row)}
                  <Fields entries={[["Caption", row.caption, true]]} />
                  <details className="media-association-record">
                    <summary>Association details</summary>
                    <Fields entries={[["Record ID", id(row)], ["Parent character ID", row.character_state_id != null ? row.character_id : null],
                      ["Display order", row.display_order]]} />
                  </details>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {empty.length > 0 && (
        <div className="media-unlinked-groups">
          <Text type="secondary">No links recorded for</Text>
          <span className="media-badges">{empty.map(({ label }) => <Tag key={label}>{label}</Tag>)}</span>
        </div>
      )}
    </section>
  );
}

function timestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function fileSize(value) {
  return value == null ? null : `${String(value).replace(/\B(?=(\d{3})+$)/g, ",")} bytes`;
}

function FileReferences({ files }) {
  return (
    <section className="media-detail-section">
      <Title level={4}>File references</Title>
      {files.length ? (
        <ul className="media-detail-list">
          {files.map((file) => {
            const filename = displayText(file.filename);
            const original = displayText(file.original_filename);
            const dimensions = file.width_px != null && file.height_px != null ? `${file.width_px} × ${file.height_px} px` : null;
            const hasTechnical = [file.sha256, file.external_file_id, file.external_revision].some(displayText);
            return (
              <li key={file.id}>
                <div className="media-file-name">
                  {(filename || original) && <Text type="secondary">{filename ? "Filename" : "Original filename"}</Text>}
                  <Text strong>{fileLabel(file)}</Text>
                </div>
                <div className="media-badges" role="group" aria-label="File metadata">
                  <Tag>{repositoryLabels[file.repository_key] || file.repository_key}</Tag>
                  <Tag>{fileRoleLabels[file.file_role] || file.file_role}</Tag>
                  <AvailabilityTag status={file.availability_status} />
                </div>
                <Fields entries={[
                  ["Original filename", filename && original !== filename ? original : null, true],
                  ["Registered location", file.storage_key, true], ["MIME type", file.mime_type],
                  ["Pixel dimensions", dimensions],
                  ["Width", !dimensions && file.width_px != null ? `${file.width_px} px` : null],
                  ["Height", !dimensions && file.height_px != null ? `${file.height_px} px` : null],
                  ["File size", fileSize(file.size_bytes)],
                  ["Last checked", timestamp(file.last_checked_at)], ["Last verified", timestamp(file.last_verified_at)],
                ]} />
                {hasTechnical && (
                  <Collapse className="media-detail-collapse" ghost size="small" items={[{
                    key: "technical", label: "Technical details", children: <Fields entries={[
                      ["SHA-256", file.sha256, true], ["External file ID", file.external_file_id, true], ["External revision", file.external_revision],
                    ]} />,
                  }]} />
                )}
              </li>
            );
          })}
        </ul>
      ) : <Text type="secondary">{noFileLabel}</Text>}
    </section>
  );
}

function AssetDetail({ asset }) {
  const [representation, setRepresentation] = useState("auto");
  const files = asset.files;
  const previewFiles = representation === "auto" ? files : files.filter((file) => file.id === representation);
  const hostingWarning = publicHostingWarning(asset.public_use_status, files);
  return (
    <div className="media-asset-detail">
      <section className="media-detail-section">
        <Title level={4}>Preview</Title>
        <MediaPreview files={previewFiles} mediaType={asset.media_type} title={asset.title} enlarge />
        {files.length > 1 && (
          <label className="media-field media-representation">
            <span>Representation</span>
            <Select aria-label="Representation" value={representation} onChange={setRepresentation}
              virtual={false} popupClassName="media-representation-options"
              options={[{ value: "auto", label: "Best available preview" }, ...files.map((file) => ({
                value: file.id, label: `${fileRoleLabels[file.file_role] || file.file_role} · ${fileLabel(file)}`,
              }))]} />
          </label>
        )}
        {hostingWarning && (
          <Alert className="media-hosting-warning" showIcon type={asset.public_use_status === "restricted" ? "error" : "warning"}
            message={hostingWarning.message} description={hostingWarning.description} />
        )}
      </section>

      <section className="media-detail-section">
        <Title level={4}>General information</Title>
        <Fields entries={[
          ["Title", asset.title, true], ["Description", asset.description, true], ["Media type", asset.media_type], ["Media subtype", asset.media_subtype],
          ["Subject part", asset.subject_part], ["Subject orientation", asset.subject_orientation],
          ["Subject sex", asset.subject_sex], ["Date created", asset.date_created], ["Imaging method", asset.imaging_method],
        ]} />
      </section>

      <ScientificAssociations asset={asset} />

      <section className="media-detail-section">
        <Title level={4}>Attribution and provenance</Title>
        <Fields entries={[
          ["Creator", displayText(asset.creator) || "Photographer unknown"],
          ["Rights holder", asset.rights_holder],
          ["License", displayText(asset.license_uri) ? <ExternalReference value={asset.license_uri} /> : "License not specified", true],
          ["Rights statement", asset.rights_statement, true], ["Credit line", asset.credit_line, true],
          ["Source reference", asset.source_reference, true],
          ["Source URL", displayText(asset.source_url) ? <ExternalReference value={asset.source_url} /> : null, true],
          ["External media identifier", asset.external_media_id], ["Derived-from asset ID", asset.derived_from_asset_id],
          ["Public-use permission", asset.public_use_status ? <PublicUseTag status={asset.public_use_status} /> : null, true],
        ]} />
      </section>

      <FileReferences files={files} />

      <section className="media-detail-section">
        <Collapse className="media-detail-collapse media-admin-collapse" ghost size="small" items={[{
          key: "administration", label: <Title level={4}>Administration</Title>, children: (
            <>
              <Fields entries={[
                ["UUID", asset.uuid, true], ["Asset ID", asset.id], ["Registered by UID", asset.created_by_uid],
                ["Registered", timestamp(asset.created_at)], ["Updated", timestamp(asset.updated_at)],
              ]} />
              {asset.metadata_json != null && (
                <div><Text strong>Additional metadata</Text><pre className="media-json">{JSON.stringify(asset.metadata_json, null, 2)}</pre></div>
              )}
            </>
          ),
        }]} />
      </section>
    </div>
  );
}

export default function MediaAssetViewer({ assetId, title, onClose }) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const current = assetId != null && result?.id === assetId && result.retry === retry ? result : null;

  useEffect(() => {
    if (assetId == null) {
      setResult(null);
      return;
    }
    const controller = new AbortController();
    fetchMediaAsset(assetId, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult({ id: assetId, retry, data });
    }).catch((error) => {
      if (!controller.signal.aborted && error.name !== "AbortError") {
        setResult({ id: assetId, retry, error: error.message, status: error.status });
      }
    });
    return () => controller.abort();
  }, [assetId, retry]);

  return (
    <Drawer open={assetId != null} onClose={onClose} width="min(1000px, 100%)"
      title={current?.data?.title || title || "Media asset"}
      classNames={{ header: "media-drawer-header", body: "media-drawer-body" }}>
      {current?.data ? <AssetDetail key={assetId} asset={current.data} />
        : current?.error ? <MediaLoadError error={current.error} status={current.status} title="Asset detail unavailable" onRetry={() => setRetry((attempt) => attempt + 1)} />
        : assetId != null && <div className="media-state" role="status"><Spin size="small" /> Loading asset…</div>}
    </Drawer>
  );
}
