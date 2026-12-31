import React from "react";
import { Button, Space, Table, Tag } from "antd";
import { FiAlertTriangle, FiExternalLink, FiGlobe, FiLock } from "react-icons/fi";
import MediaAssociationBadges, { ScientificName } from "./MediaAssociationBadges";
import MediaPreview from "./MediaPreview";
import {
  associationLabels, associationSummary, availabilityLabels, displayText, noFileLabel, publicHostingWarning,
  publicUseLabels, repositoryLabels,
} from "./mediaPresentation";

const publicUseColors = { pending: "gold", approved: "green", restricted: "red" };
const availabilityColors = { available: "green", missing: "red", unreachable: "red" };
const repositoryIcons = { hosting_public: FiGlobe, dropbox_archive: FiLock, external_url: FiExternalLink };

export function PublicUseTag({ status }) {
  return status ? <Tag color={publicUseColors[status]}>{publicUseLabels[status] || status}</Tag> : null;
}

export function AvailabilityTag({ status }) {
  return <Tag color={availabilityColors[status]}>{availabilityLabels[status] || status || "Availability unknown"}</Tag>;
}

function AssetPreview({ asset, compact }) {
  return <MediaPreview files={asset.preview_files} fileCount={asset.file_count} mediaType={asset.media_type} title={asset.title} compact={compact} />;
}

function matchDescription(reason, summaries) {
  switch (reason.type) {
    case "taxon": {
      const taxon = summaries?.taxa?.find(({ id }) => id === reason.association_id);
      return {
        parts: ["Direct taxon association", reason.label],
        nameIndex: 1, rank: taxon?.taxon_rank || "unranked",
      };
    }
    case "specimen_identification":
      return { parts: [`Specimen identification in ${reason.workspace_name}`, reason.species_name], nameIndex: 1 };
    case "description":
      return { parts: ["Description", reason.species_name, reason.workspace_name, reason.label], nameIndex: 1 };
    case "original_filename": return { parts: ["Original filename", reason.label] };
    case "file_metadata": return { parts: ["File metadata", reason.label] };
    default: return { parts: [associationLabels[reason.type]?.[0], reason.label] };
  }
}

function TableAssociations({ asset }) {
  const summaries = asset.association_summaries;
  const matches = new Map();
  for (const reason of asset.match_reasons || []) {
    const match = matchDescription(reason, summaries);
    const text = match.parts.filter(Boolean).join(" · ");
    if (text && !matches.has(text)) matches.set(text, match);
  }
  return (
    <span className="media-summary">
      {summaries && Object.values(summaries).some((items) => items.length)
        ? <MediaAssociationBadges summaries={summaries} matchReasons={asset.match_reasons} />
        : <span>{associationSummary(asset.association_counts)}</span>}
      {[...matches.entries()].slice(0, 2).map(([text, { parts, nameIndex, rank }]) => (
        <span className="media-match" key={text}>
          {parts.flatMap((part, index) => part ? [{
            index, content: index === nameIndex ? <ScientificName name={part} rank={rank} /> : part,
          }] : []).map(({ index, content }, order) => (
            <React.Fragment key={index}>{order > 0 && " · "}{content}</React.Fragment>
          ))}
        </span>
      ))}
      {matches.size > 2 && <span className="media-match">+{matches.size - 2} more matches</span>}
    </span>
  );
}

function GalleryAccess({ asset }) {
  const keys = [...new Set(asset.preview_files?.map((file) => file.repository_key))];
  const warning = publicHostingWarning(asset.public_use_status, asset.preview_files);
  return (
    <>
      <span className="media-badges">
        {keys.filter((key) => !warning || key !== "hosting_public").map((key) => {
          const Icon = repositoryIcons[key];
          return <Tag key={key} icon={Icon && <Icon aria-hidden="true" />}>{repositoryLabels[key] || key}</Tag>;
        })}
      </span>
      <span className="media-badges">
        {warning ? (
          <Tag color={publicUseColors[asset.public_use_status]} icon={<FiAlertTriangle aria-hidden="true" />}
            title={publicUseLabels[asset.public_use_status]}>{warning.message}</Tag>
        ) : <PublicUseTag status={asset.public_use_status} />}
      </span>
    </>
  );
}

export function MediaGallery({ assets, onOpen }) {
  return (
    <ul className="media-gallery">
      {assets.map((asset) => {
        const part = displayText(asset.subject_part);
        const orientation = displayText(asset.subject_orientation);
        return (
          <li key={asset.id}>
            <button className="media-card" type="button" aria-label={`View ${asset.title}`} onClick={() => onOpen(asset)}>
              <AssetPreview asset={asset} />
              <span className="media-card-body">
                <span className="media-card-title">{asset.title}</span>
                <MediaAssociationBadges summaries={asset.association_summaries} matchReasons={asset.match_reasons} />
                {(part || orientation) && (
                  <span className="media-badges">
                    {part && <Tag title="Anatomical part">{part}</Tag>}
                    {orientation && <Tag title="Subject orientation">{orientation}</Tag>}
                  </span>
                )}
                <GalleryAccess asset={asset} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function AvailabilitySummary({ asset }) {
  const statuses = [...new Set(asset.preview_files?.map((file) => file.availability_status))];
  if (!statuses.length) return asset.file_count ? "Availability unknown" : noFileLabel;
  return <Space wrap size={[0, 4]}>{statuses.map((status) => <AvailabilityTag key={status} status={status} />)}</Space>;
}

export function MediaTable({ assets, onOpen }) {
  const columns = [
    { title: "Preview", key: "preview", width: 105, render: (_, asset) => <AssetPreview asset={asset} compact /> },
    {
      title: "Asset title", dataIndex: "title", width: 225,
      render: (title, asset) => <Button className="media-table-title" type="link" onClick={(event) => { event.stopPropagation(); onOpen(asset); }}>{title}</Button>,
    },
    { title: "Scientific associations", key: "associations", width: 240, render: (_, asset) => <TableAssociations asset={asset} /> },
    { title: "Subject part", dataIndex: "subject_part", width: 140 },
    { title: "Creator", dataIndex: "creator", width: 155 },
    { title: "File availability", key: "availability", width: 155, render: (_, asset) => <AvailabilitySummary asset={asset} /> },
    { title: "Public-use permission", dataIndex: "public_use_status", width: 210, render: (status) => <PublicUseTag status={status} /> },
  ];
  return (
    <Table className="media-table" columns={columns} dataSource={assets} rowKey="id" size="small"
      pagination={false} scroll={{ x: 1230 }} onRow={(asset) => ({ onClick: () => onOpen(asset) })} />
  );
}
