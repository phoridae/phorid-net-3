-- Apply once to johnhash_phorid_taxonomy before deploying the precision-aware API.
ALTER TABLE `johnhash_phorid_taxonomy`.`specimen_observations`
  ADD COLUMN `numeric_min_decimal_places` TINYINT UNSIGNED NULL DEFAULT NULL AFTER `numeric_max`,
  ADD COLUMN `numeric_max_decimal_places` TINYINT UNSIGNED NULL DEFAULT NULL AFTER `numeric_min_decimal_places`,
  ADD CONSTRAINT `chk_specimen_observation_min_precision` CHECK (`numeric_min_decimal_places` IS NULL OR (`numeric_min` IS NOT NULL AND `numeric_min_decimal_places` BETWEEN 0 AND 6)),
  ADD CONSTRAINT `chk_specimen_observation_max_precision` CHECK (`numeric_max_decimal_places` IS NULL OR (`numeric_max` IS NOT NULL AND `numeric_max_decimal_places` BETWEEN 0 AND 6));
