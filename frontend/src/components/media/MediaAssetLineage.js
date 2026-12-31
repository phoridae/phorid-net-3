import React from "react";
import { Button, Typography } from "antd";
import MediaPreview from "./MediaPreview";

const { Text, Title } = Typography;

export function RelatedAssetLink({ asset, onInspect }) {
  return <Button type="link" className="media-lineage-link" onClick={() => onInspect(asset)}>{asset.title}</Button>;
}

function RelatedAssets({ assets, onInspect, fallback }) {
  if (!assets.length) return <Text type="secondary">{fallback}</Text>;
  return (
    <ul className="media-lineage-list">
      {assets.map((asset) => (
        <li className="media-lineage-item" key={asset.id}>
          <MediaPreview compact files={asset.preview_files} fileCount={asset.file_count} mediaType={asset.media_type} title={asset.title} />
          <div className="media-lineage-label">
            <RelatedAssetLink asset={asset} onInspect={onInspect} />
            <Text type="secondary" className="media-lineage-meta">{asset.media_type} · Asset #{asset.id}</Text>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function MediaAssetLineage({ asset, onInspect }) {
  const children = asset.derived_assets || [];
  const childCount = asset.derived_asset_count ?? children.length;
  return (
    <>
      {asset.derived_from_asset_id && (
        <section className="media-lineage-group" aria-label="Derived from">
          <Title level={5}>Derived from</Title>
          <RelatedAssets assets={asset.derived_from_asset ? [asset.derived_from_asset] : []} onInspect={onInspect}
            fallback="Parent asset details are unavailable." />
        </section>
      )}
      {childCount > 0 && (
        <section className="media-lineage-group" aria-label="Derived assets">
          <Title level={5}>Derived assets ({childCount})</Title>
          <RelatedAssets assets={children} onInspect={onInspect} fallback="Dependent asset details are unavailable." />
        </section>
      )}
    </>
  );
}
