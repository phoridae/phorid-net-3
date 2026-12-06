-- phpMyAdmin SQL Dump
-- version 5.2.3
-- https://www.phpmyadmin.net/
--
-- Host: localhost:3306
-- Generation Time: Dec 04, 2026 at 11:01 AM
-- Server version: 10.5.27-MariaDB-cll-lve
-- PHP Version: 8.1.34

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `johnhash_phorid_taxonomy`
--

-- --------------------------------------------------------

--
-- Table structure for table `characters`
--

CREATE TABLE `characters` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `anatomical_region` varchar(128) DEFAULT NULL,
  `data_type` enum('categorical','numeric_range') NOT NULL DEFAULT 'categorical',
  `unit` varchar(64) DEFAULT NULL,
  `created_by_uid` varchar(128) DEFAULT NULL,
  `visibility` enum('private','shared','public') NOT NULL DEFAULT 'private',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `character_observations`
--

CREATE TABLE `character_observations` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `description_id` bigint(20) UNSIGNED NOT NULL,
  `character_id` bigint(20) UNSIGNED NOT NULL,
  `numeric_min` decimal(12,6) DEFAULT NULL,
  `numeric_max` decimal(12,6) DEFAULT NULL,
  `evidence_basis` enum('unspecified','specimen','publication','mixed','taxonomic_judgment') NOT NULL DEFAULT 'unspecified',
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `character_observation_publications`
--

CREATE TABLE `character_observation_publications` (
  `character_observation_id` bigint(20) UNSIGNED NOT NULL,
  `publication_id` bigint(20) UNSIGNED NOT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `character_observation_specimen_evidence`
--

CREATE TABLE `character_observation_specimen_evidence` (
  `character_observation_id` bigint(20) UNSIGNED NOT NULL,
  `description_id` bigint(20) UNSIGNED NOT NULL,
  `specimen_reference_id` bigint(20) UNSIGNED NOT NULL,
  `specimen_observation_id` bigint(20) UNSIGNED NOT NULL,
  `character_id` bigint(20) UNSIGNED NOT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `character_states`
--

CREATE TABLE `character_states` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `character_id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `display_order` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `description_publications`
--

CREATE TABLE `description_publications` (
  `description_id` bigint(20) UNSIGNED NOT NULL,
  `publication_id` bigint(20) UNSIGNED NOT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `description_specimens`
--

CREATE TABLE `description_specimens` (
  `description_id` bigint(20) UNSIGNED NOT NULL,
  `specimen_reference_id` bigint(20) UNSIGNED NOT NULL,
  `reported_material_examined` tinyint(1) NOT NULL DEFAULT 0,
  `directly_examined` tinyint(1) NOT NULL DEFAULT 0,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `description_specimen_publications`
--

CREATE TABLE `description_specimen_publications` (
  `description_id` bigint(20) UNSIGNED NOT NULL,
  `specimen_reference_id` bigint(20) UNSIGNED NOT NULL,
  `publication_id` bigint(20) UNSIGNED NOT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `identification_keys`
--

CREATE TABLE `identification_keys` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `status` enum('draft','published') NOT NULL DEFAULT 'draft',
  `origin` enum('new','published_adaptation','synthesis') NOT NULL DEFAULT 'new',
  `source_publication_id` bigint(20) UNSIGNED DEFAULT NULL,
  `created_by_uid` varchar(128) DEFAULT NULL,
  `published_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `key_characters`
--

CREATE TABLE `key_characters` (
  `key_id` bigint(20) UNSIGNED NOT NULL,
  `character_id` bigint(20) UNSIGNED NOT NULL,
  `display_order` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `key_descriptions`
--

CREATE TABLE `key_descriptions` (
  `key_id` bigint(20) UNSIGNED NOT NULL,
  `description_id` bigint(20) UNSIGNED NOT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `observation_states`
--

CREATE TABLE `observation_states` (
  `observation_id` bigint(20) UNSIGNED NOT NULL,
  `character_id` bigint(20) UNSIGNED NOT NULL,
  `state_id` bigint(20) UNSIGNED NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `publications`
--

CREATE TABLE `publications` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `short_label` varchar(255) DEFAULT NULL,
  `citation` text NOT NULL,
  `doi` varchar(255) DEFAULT NULL,
  `url` text DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `species`
--

CREATE TABLE `species` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `gbif_taxon_key` bigint(20) UNSIGNED DEFAULT NULL,
  `col_xr_taxon_key` varchar(64) DEFAULT NULL,
  `genus` varchar(128) NOT NULL,
  `specific_epithet` varchar(128) DEFAULT NULL,
  `species_status` enum('published','work_in_progress') NOT NULL DEFAULT 'published',
  `working_name` varchar(255) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `species_descriptions`
--

CREATE TABLE `species_descriptions` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `workspace_id` bigint(20) UNSIGNED NOT NULL,
  `species_id` bigint(20) UNSIGNED NOT NULL,
  `sex_scope` enum('general','female','male') NOT NULL DEFAULT 'general',
  `basis` enum('publication','new_observations','mixed') DEFAULT NULL,
  `interpretation_label` varchar(255) DEFAULT NULL,
  `interpretation_type` enum('published','new_interpretation','alternative','synthesis') NOT NULL DEFAULT 'new_interpretation',
  `attribution_text` varchar(255) DEFAULT NULL,
  `derived_from_description_id` bigint(20) UNSIGNED DEFAULT NULL,
  `diagnosis` text DEFAULT NULL,
  `remarks` text DEFAULT NULL,
  `prepared_by_uid` varchar(128) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `specimen_observations`
--

CREATE TABLE `specimen_observations` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `specimen_reference_id` bigint(20) UNSIGNED NOT NULL,
  `character_id` bigint(20) UNSIGNED NOT NULL,
  `numeric_min` decimal(12,6) DEFAULT NULL,
  `numeric_max` decimal(12,6) DEFAULT NULL,
  `observation_basis` enum('direct_exam','publication','other') NOT NULL DEFAULT 'direct_exam',
  `observed_by_uid` varchar(128) DEFAULT NULL,
  `attribution_text` varchar(255) DEFAULT NULL,
  `source_publication_id` bigint(20) UNSIGNED DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ;

-- --------------------------------------------------------

--
-- Table structure for table `specimen_observation_states`
--

CREATE TABLE `specimen_observation_states` (
  `specimen_observation_id` bigint(20) UNSIGNED NOT NULL,
  `character_id` bigint(20) UNSIGNED NOT NULL,
  `state_id` bigint(20) UNSIGNED NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `specimen_references`
--

CREATE TABLE `specimen_references` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `reference_type` enum('gbif','local','publication') NOT NULL,
  `gbif_occurrence_key` bigint(20) UNSIGNED DEFAULT NULL,
  `publication_id` bigint(20) UNSIGNED DEFAULT NULL,
  `institution_code` varchar(64) DEFAULT NULL,
  `collection_code` varchar(64) DEFAULT NULL,
  `catalog_number` varchar(128) DEFAULT NULL,
  `specimen_label` varchar(255) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `workspaces`
--

CREATE TABLE `workspaces` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `owner_uid` varchar(128) DEFAULT NULL,
  `visibility` enum('private','shared','public') NOT NULL DEFAULT 'private',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `workspace_characters`
--

CREATE TABLE `workspace_characters` (
  `workspace_id` bigint(20) UNSIGNED NOT NULL,
  `character_id` bigint(20) UNSIGNED NOT NULL,
  `display_order` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `workspace_species`
--

CREATE TABLE `workspace_species` (
  `workspace_id` bigint(20) UNSIGNED NOT NULL,
  `species_id` bigint(20) UNSIGNED NOT NULL,
  `display_order` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `workspace_specimen_identifications`
--

CREATE TABLE `workspace_specimen_identifications` (
  `workspace_id` bigint(20) UNSIGNED NOT NULL,
  `specimen_reference_id` bigint(20) UNSIGNED NOT NULL,
  `species_id` bigint(20) UNSIGNED NOT NULL,
  `identified_by_uid` varchar(128) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Indexes for dumped tables
--

--
-- Indexes for table `characters`
--
ALTER TABLE `characters`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_character_name` (`name`),
  ADD KEY `idx_character_region` (`anatomical_region`),
  ADD KEY `idx_character_creator` (`created_by_uid`),
  ADD KEY `idx_character_visibility` (`visibility`);

--
-- Indexes for table `character_observations`
--
ALTER TABLE `character_observations`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_description_character` (`description_id`,`character_id`),
  ADD UNIQUE KEY `uq_observation_character` (`id`,`character_id`),
  ADD UNIQUE KEY `uq_character_observation_description_character` (`id`,`description_id`,`character_id`),
  ADD KEY `idx_character_observations_character` (`character_id`);

--
-- Indexes for table `character_observation_publications`
--
ALTER TABLE `character_observation_publications`
  ADD PRIMARY KEY (`character_observation_id`,`publication_id`),
  ADD KEY `idx_character_observation_publications_publication` (`publication_id`);

--
-- Indexes for table `character_observation_specimen_evidence`
--
ALTER TABLE `character_observation_specimen_evidence`
  ADD PRIMARY KEY (`character_observation_id`,`specimen_observation_id`),
  ADD KEY `idx_cose_description_specimen` (`description_id`,`specimen_reference_id`),
  ADD KEY `idx_cose_specimen_observation` (`specimen_observation_id`,`specimen_reference_id`,`character_id`),
  ADD KEY `idx_cose_character_observation` (`character_observation_id`,`description_id`,`character_id`);

--
-- Indexes for table `character_states`
--
ALTER TABLE `character_states`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_character_state_name` (`character_id`,`name`),
  ADD UNIQUE KEY `uq_state_character` (`id`,`character_id`),
  ADD KEY `idx_character_states_character` (`character_id`);

--
-- Indexes for table `description_publications`
--
ALTER TABLE `description_publications`
  ADD PRIMARY KEY (`description_id`,`publication_id`),
  ADD KEY `idx_description_publications_publication` (`publication_id`);

--
-- Indexes for table `description_specimens`
--
ALTER TABLE `description_specimens`
  ADD PRIMARY KEY (`description_id`,`specimen_reference_id`),
  ADD KEY `idx_description_specimens_specimen` (`specimen_reference_id`);

--
-- Indexes for table `description_specimen_publications`
--
ALTER TABLE `description_specimen_publications`
  ADD PRIMARY KEY (`description_id`,`specimen_reference_id`,`publication_id`),
  ADD KEY `idx_description_specimen_publications_publication` (`publication_id`);

--
-- Indexes for table `identification_keys`
--
ALTER TABLE `identification_keys`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_identification_keys_status` (`status`),
  ADD KEY `idx_identification_keys_origin` (`origin`),
  ADD KEY `idx_identification_keys_creator` (`created_by_uid`),
  ADD KEY `fk_identification_keys_source_publication` (`source_publication_id`);

--
-- Indexes for table `key_characters`
--
ALTER TABLE `key_characters`
  ADD PRIMARY KEY (`key_id`,`character_id`),
  ADD KEY `idx_key_characters_character` (`character_id`);

--
-- Indexes for table `key_descriptions`
--
ALTER TABLE `key_descriptions`
  ADD PRIMARY KEY (`key_id`,`description_id`),
  ADD KEY `idx_key_descriptions_description` (`description_id`);

--
-- Indexes for table `observation_states`
--
ALTER TABLE `observation_states`
  ADD PRIMARY KEY (`observation_id`,`state_id`),
  ADD KEY `idx_observation_states_state` (`state_id`),
  ADD KEY `idx_observation_states_character` (`character_id`),
  ADD KEY `fk_observation_states_observation` (`observation_id`,`character_id`),
  ADD KEY `fk_observation_states_state` (`state_id`,`character_id`);

--
-- Indexes for table `publications`
--
ALTER TABLE `publications`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_publications_short_label` (`short_label`),
  ADD KEY `idx_publications_doi` (`doi`);

--
-- Indexes for table `species`
--
ALTER TABLE `species`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_species_gbif_taxon_key` (`gbif_taxon_key`),
  ADD UNIQUE KEY `uq_species_col_xr_taxon_key` (`col_xr_taxon_key`),
  ADD KEY `idx_species_name` (`genus`,`specific_epithet`),
  ADD KEY `idx_species_genus` (`genus`),
  ADD KEY `idx_species_status` (`species_status`);

--
-- Indexes for table `species_descriptions`
--
ALTER TABLE `species_descriptions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_species_descriptions_species` (`species_id`),
  ADD KEY `idx_species_descriptions_workspace_species_sex` (`workspace_id`,`species_id`,`sex_scope`),
  ADD KEY `idx_species_descriptions_derived_from` (`derived_from_description_id`);

--
-- Indexes for table `specimen_observations`
--
ALTER TABLE `specimen_observations`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_specimen_observation_character` (`id`,`character_id`),
  ADD UNIQUE KEY `uq_specimen_observation_specimen_character` (`id`,`specimen_reference_id`,`character_id`),
  ADD KEY `idx_specimen_observations_specimen` (`specimen_reference_id`),
  ADD KEY `idx_specimen_observations_character` (`character_id`),
  ADD KEY `idx_specimen_observations_observer` (`observed_by_uid`),
  ADD KEY `idx_specimen_observations_source_publication` (`source_publication_id`);

--
-- Indexes for table `specimen_observation_states`
--
ALTER TABLE `specimen_observation_states`
  ADD PRIMARY KEY (`specimen_observation_id`,`state_id`),
  ADD KEY `idx_specimen_observation_states_state` (`state_id`),
  ADD KEY `idx_specimen_observation_states_character` (`character_id`),
  ADD KEY `fk_specimen_observation_states_observation` (`specimen_observation_id`,`character_id`),
  ADD KEY `fk_specimen_observation_states_state` (`state_id`,`character_id`);

--
-- Indexes for table `specimen_references`
--
ALTER TABLE `specimen_references`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_specimen_gbif_occurrence` (`gbif_occurrence_key`),
  ADD KEY `idx_specimen_catalog` (`institution_code`,`catalog_number`),
  ADD KEY `idx_specimen_publication` (`publication_id`);

--
-- Indexes for table `workspaces`
--
ALTER TABLE `workspaces`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_workspace_owner` (`owner_uid`),
  ADD KEY `idx_workspace_visibility` (`visibility`);

--
-- Indexes for table `workspace_characters`
--
ALTER TABLE `workspace_characters`
  ADD PRIMARY KEY (`workspace_id`,`character_id`),
  ADD KEY `idx_workspace_characters_character` (`character_id`);

--
-- Indexes for table `workspace_species`
--
ALTER TABLE `workspace_species`
  ADD PRIMARY KEY (`workspace_id`,`species_id`),
  ADD KEY `idx_workspace_species_species` (`species_id`);

--
-- Indexes for table `workspace_specimen_identifications`
--
ALTER TABLE `workspace_specimen_identifications`
  ADD PRIMARY KEY (`workspace_id`,`specimen_reference_id`),
  ADD KEY `idx_workspace_specimen_identifications_specimen` (`specimen_reference_id`),
  ADD KEY `idx_workspace_specimen_identifications_species` (`species_id`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `characters`
--
ALTER TABLE `characters`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=31;

--
-- AUTO_INCREMENT for table `character_observations`
--
ALTER TABLE `character_observations`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=36;

--
-- AUTO_INCREMENT for table `character_states`
--
ALTER TABLE `character_states`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=40;

--
-- AUTO_INCREMENT for table `identification_keys`
--
ALTER TABLE `identification_keys`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `publications`
--
ALTER TABLE `publications`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `species`
--
ALTER TABLE `species`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=31;

--
-- AUTO_INCREMENT for table `species_descriptions`
--
ALTER TABLE `species_descriptions`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=31;

--
-- AUTO_INCREMENT for table `specimen_observations`
--
ALTER TABLE `specimen_observations`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `specimen_references`
--
ALTER TABLE `specimen_references`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=21;

--
-- AUTO_INCREMENT for table `workspaces`
--
ALTER TABLE `workspaces`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=13;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `character_observations`
--
ALTER TABLE `character_observations`
  ADD CONSTRAINT `fk_character_observations_character` FOREIGN KEY (`character_id`) REFERENCES `characters` (`id`),
  ADD CONSTRAINT `fk_character_observations_description` FOREIGN KEY (`description_id`) REFERENCES `species_descriptions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `character_observation_publications`
--
ALTER TABLE `character_observation_publications`
  ADD CONSTRAINT `fk_character_observation_publications_observation` FOREIGN KEY (`character_observation_id`) REFERENCES `character_observations` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_character_observation_publications_publication` FOREIGN KEY (`publication_id`) REFERENCES `publications` (`id`);

--
-- Constraints for table `character_observation_specimen_evidence`
--
ALTER TABLE `character_observation_specimen_evidence`
  ADD CONSTRAINT `fk_cose_character_observation` FOREIGN KEY (`character_observation_id`,`description_id`,`character_id`) REFERENCES `character_observations` (`id`, `description_id`, `character_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_cose_description_specimen` FOREIGN KEY (`description_id`,`specimen_reference_id`) REFERENCES `description_specimens` (`description_id`, `specimen_reference_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_cose_specimen_observation` FOREIGN KEY (`specimen_observation_id`,`specimen_reference_id`,`character_id`) REFERENCES `specimen_observations` (`id`, `specimen_reference_id`, `character_id`) ON DELETE CASCADE;

--
-- Constraints for table `character_states`
--
ALTER TABLE `character_states`
  ADD CONSTRAINT `fk_character_states_character` FOREIGN KEY (`character_id`) REFERENCES `characters` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `description_publications`
--
ALTER TABLE `description_publications`
  ADD CONSTRAINT `fk_description_publications_description` FOREIGN KEY (`description_id`) REFERENCES `species_descriptions` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_description_publications_publication` FOREIGN KEY (`publication_id`) REFERENCES `publications` (`id`);

--
-- Constraints for table `description_specimens`
--
ALTER TABLE `description_specimens`
  ADD CONSTRAINT `fk_description_specimens_description` FOREIGN KEY (`description_id`) REFERENCES `species_descriptions` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_description_specimens_specimen` FOREIGN KEY (`specimen_reference_id`) REFERENCES `specimen_references` (`id`);

--
-- Constraints for table `description_specimen_publications`
--
ALTER TABLE `description_specimen_publications`
  ADD CONSTRAINT `fk_description_specimen_publications_description_specimen` FOREIGN KEY (`description_id`,`specimen_reference_id`) REFERENCES `description_specimens` (`description_id`, `specimen_reference_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_description_specimen_publications_publication` FOREIGN KEY (`publication_id`) REFERENCES `publications` (`id`);

--
-- Constraints for table `identification_keys`
--
ALTER TABLE `identification_keys`
  ADD CONSTRAINT `fk_identification_keys_source_publication` FOREIGN KEY (`source_publication_id`) REFERENCES `publications` (`id`) ON DELETE SET NULL;

--
-- Constraints for table `key_characters`
--
ALTER TABLE `key_characters`
  ADD CONSTRAINT `fk_key_characters_character` FOREIGN KEY (`character_id`) REFERENCES `characters` (`id`),
  ADD CONSTRAINT `fk_key_characters_key` FOREIGN KEY (`key_id`) REFERENCES `identification_keys` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `key_descriptions`
--
ALTER TABLE `key_descriptions`
  ADD CONSTRAINT `fk_key_descriptions_description` FOREIGN KEY (`description_id`) REFERENCES `species_descriptions` (`id`),
  ADD CONSTRAINT `fk_key_descriptions_key` FOREIGN KEY (`key_id`) REFERENCES `identification_keys` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `observation_states`
--
ALTER TABLE `observation_states`
  ADD CONSTRAINT `fk_observation_states_observation` FOREIGN KEY (`observation_id`,`character_id`) REFERENCES `character_observations` (`id`, `character_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_observation_states_state` FOREIGN KEY (`state_id`,`character_id`) REFERENCES `character_states` (`id`, `character_id`);

--
-- Constraints for table `species_descriptions`
--
ALTER TABLE `species_descriptions`
  ADD CONSTRAINT `fk_species_descriptions_derived_from` FOREIGN KEY (`derived_from_description_id`) REFERENCES `species_descriptions` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_species_descriptions_workspace_species` FOREIGN KEY (`workspace_id`,`species_id`) REFERENCES `workspace_species` (`workspace_id`, `species_id`) ON DELETE CASCADE;

--
-- Constraints for table `specimen_observations`
--
ALTER TABLE `specimen_observations`
  ADD CONSTRAINT `fk_specimen_observations_character` FOREIGN KEY (`character_id`) REFERENCES `characters` (`id`),
  ADD CONSTRAINT `fk_specimen_observations_source_publication` FOREIGN KEY (`source_publication_id`) REFERENCES `publications` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_specimen_observations_specimen` FOREIGN KEY (`specimen_reference_id`) REFERENCES `specimen_references` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `specimen_observation_states`
--
ALTER TABLE `specimen_observation_states`
  ADD CONSTRAINT `fk_specimen_observation_states_observation` FOREIGN KEY (`specimen_observation_id`,`character_id`) REFERENCES `specimen_observations` (`id`, `character_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_specimen_observation_states_state` FOREIGN KEY (`state_id`,`character_id`) REFERENCES `character_states` (`id`, `character_id`);

--
-- Constraints for table `specimen_references`
--
ALTER TABLE `specimen_references`
  ADD CONSTRAINT `fk_specimen_reference_publication` FOREIGN KEY (`publication_id`) REFERENCES `publications` (`id`) ON DELETE SET NULL;

--
-- Constraints for table `workspace_characters`
--
ALTER TABLE `workspace_characters`
  ADD CONSTRAINT `fk_workspace_characters_character` FOREIGN KEY (`character_id`) REFERENCES `characters` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_workspace_characters_workspace` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `workspace_species`
--
ALTER TABLE `workspace_species`
  ADD CONSTRAINT `fk_workspace_species_species` FOREIGN KEY (`species_id`) REFERENCES `species` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_workspace_species_workspace` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `workspace_specimen_identifications`
--
ALTER TABLE `workspace_specimen_identifications`
  ADD CONSTRAINT `fk_workspace_specimen_identifications_species` FOREIGN KEY (`species_id`) REFERENCES `species` (`id`),
  ADD CONSTRAINT `fk_workspace_specimen_identifications_specimen` FOREIGN KEY (`specimen_reference_id`) REFERENCES `specimen_references` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_workspace_specimen_identifications_workspace` FOREIGN KEY (`workspace_id`) REFERENCES `workspaces` (`id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
