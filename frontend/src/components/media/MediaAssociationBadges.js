import React from "react";
import { Tag } from "antd";
import { specimenLabel } from "./mediaPresentation";

const italicRanks = new Set(["genus", "subgenus", "species", "subspecies", "variety", "form", "species aggregate"]);

export function ScientificName({ name, rank = "species" }) {
  if (!name || !italicRanks.has(rank?.trim().toLowerCase())) return name;
  const qualifier = name.search(/\s+(?:spp?\.(?=\s|$)|\()/i);
  return qualifier < 0 ? <i>{name}</i> : <><i>{name.slice(0, qualifier)}</i>{name.slice(qualifier)}</>;
}

const badgeGroups = [
  {
    type: "taxon", group: "taxa", key: "id", color: "blue",
    label: (row) => <ScientificName name={row.scientific_name} rank={row.taxon_rank} />,
    title: (row) => `Direct taxon association · ${row.taxon_rank}`,
  },
  {
    type: "specimen", group: "specimens", key: "specimen_reference_id", color: "cyan",
    label: (row) => specimenLabel(row) || "Unlabeled specimen",
    title: (row) => [
      `Specimen #${row.specimen_reference_id}`,
      ...row.workspace_identifications.map(({ workspace_name, species_name }) => `${workspace_name} · ${species_name}`),
    ].join("\n"),
  },
  {
    type: "character", group: "characters", key: "character_id", color: "purple",
    label: (row) => row.character_name,
    title: (row) => `Character #${row.character_id}`,
  },
  {
    type: "character_state", group: "character_states", key: "character_state_id", color: "purple",
    label: (row) => row.state_name,
    title: (row) => `${row.character_name} — ${row.state_name} · Character #${row.character_id} · State #${row.character_state_id}`,
  },
  {
    type: "description", group: "descriptions", key: "description_id", color: "geekblue",
    label: (row) => <ScientificName name={row.species_name} />,
    title: (row) => [row.workspace_name, row.interpretation_label, row.sex_scope, `Description #${row.description_id}`].filter(Boolean).join(" · "),
  },
];

export default function MediaAssociationBadges({ summaries, matchReasons = [], limit = 3 }) {
  const matchedLinks = new Set(matchReasons
    .filter((reason) => reason.association_id != null)
    .map(({ type, association_id }) => `${type === "specimen_identification" ? "specimen" : type}:${association_id}`));
  const badges = badgeGroups.flatMap(({ type, group, key, color, label, title }) =>
    (summaries?.[group] || []).map((row) => ({ id: `${type}:${row[key]}`, color, label: label(row), title: title(row) })));
  badges.sort((left, right) => Number(matchedLinks.has(right.id)) - Number(matchedLinks.has(left.id)));
  if (!badges.length) return null;
  return (
    <span className="media-badges">
      {badges.slice(0, limit).map(({ id, color, label, title }) => <Tag color={color} title={title} key={id}>{label}</Tag>)}
      {badges.length > limit && <Tag>+{badges.length - limit} more</Tag>}
    </span>
  );
}
