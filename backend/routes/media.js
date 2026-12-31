const express = require("express");
const pool = require("../dbTaxonomy");
const requireAdmin = require("../middleware/requireAdmin");
const { assetDetail, listAssets } = require("../services/mediaQueries");
const { id } = require("../services/mediaValidation");
const {
  associationType, createAsset, createAssociation, createFile, deleteAsset, deleteAssociation, deleteFile,
  patchAsset, patchAssociation, patchFile, transaction,
} = require("../services/mediaLibrary");

const router = express.Router();
router.use(requireAdmin);

function handle(handler, { status = 200, duplicate, deleteConflict, locationLock } = {}) {
  return async (req, res, next) => {
    try {
      const result = await transaction(pool, (db) => handler(req, db), locationLock?.(req));
      return status === 204 ? res.status(204).end() : res.status(status).json(result);
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message });
      if (error.code === "ER_DUP_ENTRY") {
        return res.status(409).json({ error: duplicate || "The media record or association already exists" });
      }
      if (["ER_ROW_IS_REFERENCED_2", "ER_NO_REFERENCED_ROW_2", "ER_ROW_IS_REFERENCED", "ER_NO_REFERENCED_ROW"].includes(error.code)) {
        return res.status(409).json({ error: deleteConflict || "Edit conflicts with an existing relationship" });
      }
      if (["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(error.code)) {
        return res.status(409).json({ error: "Media records changed concurrently. Retry the request." });
      }
      return next(error);
    }
  };
}

for (const parameter of ["assetId", "fileId", "associationId", "type"]) {
  router.param(parameter, (req, res, next, value) => {
    try {
      if (parameter === "type") associationType(value, "association type");
      else id(value, parameter);
      next();
    } catch (error) {
      res.status(error.status).json({ error: error.message });
    }
  });
}

router.get("/assets", handle((req, db) => listAssets(db, req.query)));
router.post("/assets", handle((req, db) => createAsset(db, req.body, req.user.uid), {
  status: 201,
  locationLock: (req) => Array.isArray(req.body?.files) && req.body.files.length > 0,
}));
router.get("/assets/:assetId", handle((req, db) => assetDetail(db, req.params.assetId)));
router.patch("/assets/:assetId", handle((req, db) => patchAsset(db, req.params.assetId, req.body)));
router.delete("/assets/:assetId", handle((req, db) => deleteAsset(db, req.params.assetId), {
  status: 204,
  deleteConflict: "Cannot delete media asset while file references, scientific associations, or derived assets reference it",
}));

router.post("/assets/:assetId/files", handle((req, db) => createFile(db, req.params.assetId, req.body, req.user.uid), {
  status: 201, locationLock: () => true,
}));
router.patch("/assets/:assetId/files/:fileId", handle((req, db) => patchFile(db, req.params.assetId, req.params.fileId, req.body), {
  locationLock: (req) => req.body != null && ["repository_key", "storage_key"].some((key) => Object.hasOwn(req.body, key)),
}));
router.delete("/assets/:assetId/files/:fileId", handle((req, db) => deleteFile(db, req.params.assetId, req.params.fileId), { status: 204 }));

const links = "/assets/:assetId/associations/:type";
const duplicate = "This media asset already has an association with the same entity or taxonomic identifier";
router.post(links, handle((req, db) => createAssociation(db, req.params.assetId, req.params.type, req.body, req.user.uid), { status: 201, duplicate }));
router.patch(`${links}/:associationId`, handle((req, db) =>
  patchAssociation(db, req.params.assetId, req.params.type, req.params.associationId, req.body), { duplicate }));
router.delete(`${links}/:associationId`, handle((req, db) =>
  deleteAssociation(db, req.params.assetId, req.params.type, req.params.associationId), { status: 204 }));

module.exports = router;
