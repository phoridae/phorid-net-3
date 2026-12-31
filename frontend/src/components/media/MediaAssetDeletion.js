import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Modal, Typography } from "antd";
import { deleteMediaAsset } from "../../utils/api/media";
import { RelatedAssetLink } from "./MediaAssetLineage";
import MediaLoadError from "./MediaLoadError";

const dependencyLabels = [
  ["files", "registered file reference", "registered file references"],
  ["specimens", "specimen association", "specimen associations"],
  ["characters", "character association", "character associations"],
  ["character_states", "character state association", "character state associations"],
  ["descriptions", "species description association", "species description associations"],
  ["taxa", "taxon association", "taxon associations"],
  ["derived_asset_count", "derived media asset", "derived media assets"],
];

function dependencyCount(asset, key) {
  const value = asset[key];
  if (Array.isArray(value)) return value.length;
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export default function MediaAssetDeletion({ asset, onDeleted, onConflict, onInspect }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);
  const request = useRef(null);

  useEffect(() => () => request.current?.abort(), []);

  const counts = dependencyLabels.map(([key, one, many]) => ({ key, count: dependencyCount(asset, key), one, many }));
  const dependencies = counts.filter(({ count }) => count > 0);
  const hasUnknownCounts = counts.some(({ count }) => count === null);
  const canDelete = !dependencies.length && !hasUnknownCounts;
  const derivedAssets = asset.derived_assets || [];

  async function removeAsset() {
    if (request.current || !canDelete) return;
    const controller = new AbortController();
    request.current = controller;
    setDeleting(true);
    setError(null);
    try {
      await deleteMediaAsset(asset.id, { signal: controller.signal });
      if (!controller.signal.aborted) onDeleted();
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure.status === 409) {
        setConfirming(false);
        onConflict(failure.message);
      } else setError(failure);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setDeleting(false);
    }
  }

  return (
    <div className="media-delete-action">
      {dependencies.length > 0 && (
        <Alert showIcon type="warning" message="This asset cannot be deleted because it is still in use."
          description={<ul className="media-delete-dependencies">{dependencies.map(({ key, count, one, many }) => (
            <li key={key}>
              <span>{count} {count === 1 ? one : many}</span>
              {key === "derived_asset_count" && derivedAssets.length > 0 && (
                <ul className="media-delete-derived" aria-label="Dependent derived assets">
                  {derivedAssets.map((child) => <li key={child.id}><RelatedAssetLink asset={child} onInspect={onInspect} /></li>)}
                </ul>
              )}
            </li>
          ))}</ul>} />
      )}
      {hasUnknownCounts && <Typography.Text type="secondary">Some dependency counts are unavailable. Reload the asset to check deletion eligibility.</Typography.Text>}
      <Button danger disabled={!canDelete} onClick={() => { setError(null); setConfirming(true); }}>Delete asset</Button>
      <Modal open={confirming} title="Delete media asset?" okText="Delete asset" okButtonProps={{ danger: true, disabled: deleting }}
        cancelButtonProps={{ disabled: deleting }} confirmLoading={deleting}
        closable={!deleting} keyboard={!deleting} maskClosable={!deleting}
        onCancel={() => { if (!request.current) setConfirming(false); }} onOk={removeAsset}>
        <p className="media-delete-confirmation">You are about to permanently delete the media asset “{asset.title}.”</p>
        <p>This removes its metadata record from Phorid.net. No physical image files will be deleted.</p>
        {error && <MediaLoadError error={error.message} status={error.status} title="Unable to delete the asset" />}
      </Modal>
    </div>
  );
}
