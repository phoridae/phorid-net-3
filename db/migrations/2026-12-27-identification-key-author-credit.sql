-- Apply before deploying the draft identification key builder.
ALTER TABLE `johnhash_phorid_taxonomy`.`identification_keys`
  ADD COLUMN `author_credit` varchar(255) DEFAULT NULL AFTER `created_by_uid`;
