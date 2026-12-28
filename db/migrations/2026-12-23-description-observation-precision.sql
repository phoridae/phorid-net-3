-- Apply after the specimen observation precision migration and before deploying the synthesis API.
ALTER TABLE `johnhash_phorid_taxonomy`.`character_observations`
  ADD COLUMN `numeric_min_decimal_places` TINYINT UNSIGNED NULL DEFAULT NULL AFTER `numeric_max`,
  ADD COLUMN `numeric_max_decimal_places` TINYINT UNSIGNED NULL DEFAULT NULL AFTER `numeric_min_decimal_places`,
  ADD CONSTRAINT `chk_character_observation_min_precision` CHECK (`numeric_min_decimal_places` IS NULL OR (`numeric_min` IS NOT NULL AND `numeric_min_decimal_places` BETWEEN 0 AND 6)),
  ADD CONSTRAINT `chk_character_observation_max_precision` CHECK (`numeric_max_decimal_places` IS NULL OR (`numeric_max` IS NOT NULL AND `numeric_max_decimal_places` BETWEEN 0 AND 6));
