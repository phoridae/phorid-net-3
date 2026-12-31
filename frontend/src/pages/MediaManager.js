import React, { useCallback, useEffect, useState } from "react";
import { Button, Empty, Input, Pagination, Segmented, Select, Spin, Typography } from "antd";
import { FiGrid, FiList, FiSearch } from "react-icons/fi";
import MediaAssetEditor from "../components/media/MediaAssetEditor";
import MediaAssetViewer from "../components/media/MediaAssetViewer";
import MediaLoadError from "../components/media/MediaLoadError";
import { MediaGallery, MediaTable } from "../components/media/MediaResults";
import { associationLabels, availabilityLabels, publicUseLabels } from "../components/media/mediaPresentation";
import useDebouncedSearch from "../components/taxonomy/useDebouncedSearch";
import { fetchMediaAssets } from "../utils/api/media";
import "../components/media/media.css";

const associationOptions = Object.fromEntries(Object.entries(associationLabels).map(([key, [label]]) => [key, label]));
const sorts = { updated_desc: "Recently updated", created_desc: "Recently registered", title_asc: "Title A–Z", title_desc: "Title Z–A" };
const asOptions = (items) => Object.entries(items).map(([value, label]) => ({ value, label }));
const apiFilters = (filters) => Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value?.trim()]));

function SelectField({ label, options, value, onChange }) {
  return (
    <label className="media-field">
      <span>{label}</span>
      <Select aria-label={label} value={value || undefined} onChange={onChange} options={asOptions(options)}
        allowClear placeholder="All" />
    </label>
  );
}

function TextField({ label, value, onChange, maxLength }) {
  return (
    <label className="media-field">
      <span>{label}</span>
      <Input aria-label={label} allowClear placeholder="Exact value" value={value || ""}
        onChange={(event) => onChange(event.target.value)} maxLength={maxLength} />
    </label>
  );
}

export default function MediaManager() {
  const [criteria, setCriteria] = useState({ q: "", filters: {}, page: 1, limit: 25, sort: "updated_desc", delay: 0 });
  const [view, setView] = useState("gallery");
  const [moreFilters, setMoreFilters] = useState(false);
  const [activeAsset, setActiveAsset] = useState(null);
  const [registering, setRegistering] = useState(false);
  const [registrationCheck, setRegistrationCheck] = useState(null);
  const [registrationNotice, setRegistrationNotice] = useState("");
  const [reload, setReload] = useState(0);

  const { q, filters, page, limit, sort, delay } = criteria;
  const load = useCallback((query, { signal }) => fetchMediaAssets({
    q: query || undefined,
    filters: apiFilters(filters),
    page, limit, sort, signal,
  }), [filters, page, limit, sort]);
  const { data, error, errorStatus, loading } = useDebouncedSearch(q, load, { minLength: 0, delay, reload });
  const hasFilters = Object.values(filters).some((value) => value?.trim());
  const matching = Boolean(q.trim()) || hasFilters;

  useEffect(() => {
    if (!data || data.pagination.page !== page) return;
    const lastPage = Math.max(1, Math.ceil(data.pagination.total / limit));
    if (page > lastPage) setCriteria((current) => ({ ...current, page: lastPage, delay: 0 }));
  }, [data, page, limit]);

  useEffect(() => {
    if (!registrationCheck) return undefined;
    const controller = new AbortController();
    fetchMediaAssets({ ...registrationCheck, limit: 1, signal: controller.signal }).then(({ pagination }) => {
      if (!controller.signal.aborted && pagination.total === 0) {
        setRegistrationNotice("Asset registered. It does not match the current search or filters.");
      }
    }).catch(() => {
      if (!controller.signal.aborted) setRegistrationNotice("Asset registered. Its match against the current filters could not be checked.");
    });
    return () => controller.abort();
  }, [registrationCheck]);

  function openAsset(asset) {
    setRegistrationCheck(null);
    setRegistrationNotice("");
    setActiveAsset(asset);
  }

  function refresh() {
    setReload((value) => value + 1);
  }

  function registerAsset(asset) {
    setRegistering(false);
    openAsset(asset);
    if (matching) setRegistrationCheck({ q: q.trim() || undefined, filters: { ...apiFilters(filters), asset_id: asset.id } });
    refresh();
  }

  function changeFilter(name, value, debounce = false) {
    setCriteria((current) => ({ ...current, page: 1, delay: debounce ? 350 : 0, filters: { ...current.filters, [name]: value } }));
  }

  function textFilter(name, label, maxLength) {
    return <TextField label={label} maxLength={maxLength} value={filters[name]} onChange={(value) => changeFilter(name, value, true)} />;
  }

  return (
    <main className="media-manager">
      <div className="media-manager-content">
        <div className="media-manager-heading">
          <Typography.Title level={2}>Media Manager</Typography.Title>
          <Button type="primary" onClick={() => setRegistering(true)}>Register asset</Button>
        </div>
        <div className="media-controls">
          <Input className="media-search" aria-label="Search media" allowClear prefix={<FiSearch aria-hidden="true" />}
            placeholder="Search taxa, specimens, characters, filenames or creators"
            value={q} maxLength={255}
            onChange={(event) => {
              const q = event.target.value;
              setCriteria((current) => ({ ...current, q, page: 1, delay: q.trim() ? 350 : 0 }));
            }}
          />
          <div className="media-filter-bar">
            <SelectField label="Association type" options={associationOptions} value={filters.association_type} onChange={(value) => changeFilter("association_type", value)} />
            {textFilter("subject_part", "Subject part", 128)}
            <SelectField label="File availability" options={availabilityLabels} value={filters.availability_status} onChange={(value) => changeFilter("availability_status", value)} />
            <Button aria-expanded={moreFilters} aria-controls="media-more-filters" onClick={() => setMoreFilters(!moreFilters)}>More filters</Button>
            <Button type="link" disabled={!hasFilters} onClick={() => setCriteria((current) => ({ ...current, page: 1, filters: {}, delay: 0 }))}>Clear filters</Button>
          </div>
          <div id="media-more-filters" className="media-filter-bar" hidden={!moreFilters}>
            {textFilter("media_type", "Media type", 64)}
            {textFilter("media_subtype", "Media subtype", 64)}
            {textFilter("subject_orientation", "Subject orientation", 64)}
            <SelectField label="Public-use permission" options={publicUseLabels} value={filters.public_use_status} onChange={(value) => changeFilter("public_use_status", value)} />
          </div>
        </div>

        <div className="media-results-bar">
          <span aria-live="polite" className="media-result-count">{data && `${data.pagination.total.toLocaleString()} ${data.pagination.total === 1 ? "asset" : "assets"}`}</span>
          <div className="media-view-controls">
            <Select aria-label="Sort media" value={sort} options={asOptions(sorts)}
              onChange={(sort) => setCriteria((current) => ({ ...current, page: 1, sort, delay: 0 }))} />
            <Segmented aria-label="Media view" value={view} onChange={setView} options={[
              { label: "Gallery", icon: <FiGrid aria-hidden="true" />, value: "gallery" },
              { label: "Table", icon: <FiList aria-hidden="true" />, value: "table" },
            ]} />
          </div>
        </div>

        {error ? <MediaLoadError error={error} status={errorStatus} title="Unable to load media" onRetry={() => setReload((value) => value + 1)} />
          : loading || !data ? <div className="media-state" role="status"><Spin size="small" /> Loading media…</div>
          : !data.assets.length ? <Empty className="media-state" image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={data.pagination.total ? "No assets on this page" : matching ? "No matching media" : "The media library is empty"} />
          : view === "gallery" ? <MediaGallery assets={data.assets} onOpen={openAsset} />
          : <MediaTable assets={data.assets} onOpen={openAsset} />}

        {Boolean(data?.pagination.total) && (
          <Pagination className="media-pagination" current={page} pageSize={limit} total={data.pagination.total}
            pageSizeOptions={[25, 50, 100]} showSizeChanger
            onChange={(nextPage, nextLimit) => setCriteria((current) => ({
              ...current, page: nextLimit === current.limit ? nextPage : 1, limit: nextLimit, delay: 0,
            }))} />
        )}
      </div>
      <MediaAssetViewer assetId={activeAsset?.id} title={activeAsset?.title} registrationNotice={registrationNotice}
        onClose={() => openAsset(null)} onUpdated={(saved) => { if (saved.id === activeAsset?.id) openAsset(saved); refresh(); }}
        onDeleted={(id) => { if (id === activeAsset?.id) openAsset(null); refresh(); }} />
      {registering && <MediaAssetEditor onClose={() => setRegistering(false)} onSaved={registerAsset} />}
    </main>
  );
}
