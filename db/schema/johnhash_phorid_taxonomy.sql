-- phpMyAdmin SQL Dump
-- version 5.2.3
-- https://www.phpmyadmin.net/
--
-- Host: localhost:3306
-- Generation Time: Dec 30, 2026 at 03:39 PM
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

--
-- Dumping data for table `characters`
--

INSERT INTO `characters` (`id`, `name`, `description`, `anatomical_region`, `data_type`, `unit`, `created_by_uid`, `visibility`, `created_at`, `updated_at`) VALUES
(31, 'Anepisternal setae', NULL, NULL, 'categorical', NULL, 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'shared', '2026-12-06 17:54:09', '2026-12-06 17:54:09'),
(32, 'Frons color', NULL, NULL, 'categorical', NULL, 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'private', '2026-12-06 17:54:56', '2026-12-06 17:54:56'),
(33, 'Scutellar setae', NULL, NULL, 'categorical', NULL, 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'shared', '2026-12-06 17:56:28', '2026-12-06 17:56:28'),
(34, 'Body length', NULL, NULL, 'numeric_range', 'mm', 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'shared', '2026-12-06 17:56:50', '2026-12-06 17:56:50'),
(35, 'Wing length', NULL, NULL, 'numeric_range', 'mm', 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'shared', '2026-12-06 17:57:25', '2026-12-06 17:57:25'),
(36, 'Anepisternal setae', NULL, NULL, 'categorical', NULL, 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'shared', '2026-12-06 18:16:59', '2026-12-06 18:16:59');

-- --------------------------------------------------------

--
-- Table structure for table `character_media`
--

CREATE TABLE `character_media` (
  `character_id` bigint(20) UNSIGNED NOT NULL,
  `media_asset_id` bigint(20) UNSIGNED NOT NULL,
  `caption` text DEFAULT NULL,
  `display_order` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `created_by_uid` varchar(128) DEFAULT NULL,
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
  `numeric_min_decimal_places` tinyint(3) UNSIGNED DEFAULT NULL,
  `numeric_max_decimal_places` tinyint(3) UNSIGNED DEFAULT NULL,
  `evidence_basis` enum('unspecified','specimen','publication','mixed','taxonomic_judgment') NOT NULL DEFAULT 'unspecified',
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ;

--
-- Dumping data for table `character_observations`
--

INSERT INTO `character_observations` (`id`, `description_id`, `character_id`, `numeric_min`, `numeric_max`, `numeric_min_decimal_places`, `numeric_max_decimal_places`, `evidence_basis`, `notes`, `created_at`, `updated_at`) VALUES
(36, 31, 31, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-24 17:32:21', '2026-12-24 17:32:21'),
(37, 31, 34, 4.990000, 4.990000, 2, 2, 'specimen', NULL, '2026-12-24 17:32:21', '2026-12-24 17:32:21'),
(38, 31, 32, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-24 17:32:22', '2026-12-24 17:32:22'),
(39, 31, 33, NULL, NULL, NULL, NULL, 'unspecified', NULL, '2026-12-24 17:32:22', '2026-12-24 17:32:22'),
(40, 31, 35, 4.990000, 5.000000, NULL, NULL, 'specimen', NULL, '2026-12-24 17:32:22', '2026-12-24 17:32:22'),
(49, 34, 31, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-27 17:40:52', '2026-12-27 17:40:52'),
(50, 34, 34, 4.350000, 4.990000, 2, 2, 'specimen', NULL, '2026-12-27 17:40:53', '2026-12-27 18:01:33'),
(51, 34, 32, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-27 17:40:53', '2026-12-27 18:27:28'),
(52, 34, 33, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-27 17:40:53', '2026-12-27 17:40:53'),
(53, 34, 35, 4.130000, 5.100000, 2, 1, 'specimen', NULL, '2026-12-27 17:40:53', '2026-12-27 17:59:25'),
(54, 35, 31, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-27 18:28:15', '2026-12-27 18:28:15'),
(55, 35, 34, 4.350000, 4.990000, 2, 2, 'specimen', NULL, '2026-12-27 18:28:15', '2026-12-27 18:28:15'),
(56, 35, 32, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-27 18:28:15', '2026-12-27 18:28:15'),
(57, 35, 33, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-27 18:28:15', '2026-12-27 18:28:15'),
(58, 35, 35, 4.130000, 4.440000, 2, 2, 'specimen', NULL, '2026-12-27 18:28:15', '2026-12-27 18:30:06'),
(67, 37, 31, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:00:31', '2026-12-28 19:00:31'),
(68, 37, 34, 4.090000, 4.090000, 2, 2, 'specimen', NULL, '2026-12-28 19:00:31', '2026-12-28 19:00:31'),
(69, 37, 32, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:00:31', '2026-12-28 19:00:31'),
(70, 37, 33, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:00:32', '2026-12-28 19:00:32'),
(71, 37, 35, 3.780000, 3.780000, 2, 2, 'specimen', NULL, '2026-12-28 19:00:32', '2026-12-28 19:00:32'),
(72, 38, 31, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:01:19', '2026-12-28 19:01:19'),
(73, 38, 34, 2.400000, 2.400000, NULL, NULL, 'specimen', NULL, '2026-12-28 19:01:19', '2026-12-28 19:01:19'),
(74, 38, 32, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:01:20', '2026-12-28 19:01:20'),
(75, 38, 33, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:01:20', '2026-12-28 19:01:20'),
(76, 38, 35, 4.000000, 5.600000, NULL, NULL, 'specimen', NULL, '2026-12-28 19:01:20', '2026-12-28 19:01:20'),
(77, 39, 31, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:01:49', '2026-12-28 19:01:49'),
(78, 39, 34, 5.000000, 5.990000, 1, 2, 'specimen', NULL, '2026-12-28 19:01:49', '2026-12-28 19:01:49'),
(79, 39, 32, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:01:50', '2026-12-28 19:01:50'),
(80, 39, 33, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:01:50', '2026-12-28 19:01:50'),
(81, 39, 35, 4.900000, 4.900000, 1, 1, 'specimen', NULL, '2026-12-28 19:01:50', '2026-12-28 19:01:50'),
(82, 40, 31, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:07:08', '2026-12-28 19:07:08'),
(83, 40, 36, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:07:08', '2026-12-28 19:07:08'),
(84, 40, 34, 2.400000, 2.400000, NULL, NULL, 'specimen', NULL, '2026-12-28 19:07:08', '2026-12-28 19:07:08'),
(85, 40, 32, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:07:08', '2026-12-28 19:07:08'),
(86, 40, 33, NULL, NULL, NULL, NULL, 'specimen', NULL, '2026-12-28 19:07:09', '2026-12-28 19:07:09'),
(87, 40, 35, 4.000000, 5.600000, NULL, NULL, 'specimen', NULL, '2026-12-28 19:07:09', '2026-12-28 19:07:09');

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

--
-- Dumping data for table `character_observation_specimen_evidence`
--

INSERT INTO `character_observation_specimen_evidence` (`character_observation_id`, `description_id`, `specimen_reference_id`, `specimen_observation_id`, `character_id`, `notes`, `created_at`) VALUES
(36, 31, 22, 18, 31, NULL, '2026-12-24 17:32:21'),
(37, 31, 22, 31, 34, NULL, '2026-12-24 17:32:22'),
(38, 31, 22, 27, 32, NULL, '2026-12-24 17:32:22'),
(40, 31, 22, 30, 35, NULL, '2026-12-24 17:32:22'),
(49, 34, 24, 34, 31, NULL, '2026-12-27 17:40:52'),
(49, 34, 26, 40, 31, NULL, '2026-12-27 17:59:24'),
(49, 34, 27, 45, 31, NULL, '2026-12-27 18:01:33'),
(50, 34, 24, 35, 34, NULL, '2026-12-27 17:40:53'),
(50, 34, 26, 41, 34, NULL, '2026-12-27 17:59:25'),
(50, 34, 27, 46, 34, NULL, '2026-12-27 18:01:33'),
(51, 34, 24, 36, 32, NULL, '2026-12-27 18:27:28'),
(51, 34, 26, 42, 32, NULL, '2026-12-27 23:08:05'),
(51, 34, 27, 51, 32, NULL, '2026-12-27 23:08:05'),
(52, 34, 24, 37, 33, NULL, '2026-12-27 17:40:53'),
(52, 34, 26, 43, 33, NULL, '2026-12-27 17:59:25'),
(52, 34, 27, 48, 33, NULL, '2026-12-27 18:01:33'),
(53, 34, 24, 39, 35, NULL, '2026-12-27 17:40:53'),
(53, 34, 26, 44, 35, NULL, '2026-12-27 17:59:25'),
(53, 34, 27, 49, 35, NULL, '2026-12-27 18:01:33'),
(54, 35, 24, 34, 31, NULL, '2026-12-27 17:40:52'),
(54, 35, 27, 45, 31, NULL, '2026-12-27 18:01:33'),
(55, 35, 24, 35, 34, NULL, '2026-12-27 17:40:53'),
(55, 35, 27, 46, 34, NULL, '2026-12-27 18:01:33'),
(56, 35, 24, 36, 32, NULL, '2026-12-27 18:27:28'),
(57, 35, 24, 37, 33, NULL, '2026-12-27 17:40:53'),
(57, 35, 27, 48, 33, NULL, '2026-12-27 18:01:33'),
(58, 35, 24, 39, 35, NULL, '2026-12-27 17:40:53'),
(58, 35, 27, 49, 35, NULL, '2026-12-27 18:01:33'),
(67, 37, 25, 59, 31, NULL, '2026-12-28 19:00:31'),
(68, 37, 25, 58, 34, NULL, '2026-12-28 19:00:31'),
(69, 37, 25, 57, 32, NULL, '2026-12-28 19:00:32'),
(70, 37, 25, 56, 33, NULL, '2026-12-28 19:00:32'),
(71, 37, 25, 55, 35, NULL, '2026-12-28 19:00:32'),
(72, 38, 21, 17, 31, NULL, '2026-12-28 19:01:19'),
(73, 38, 21, 24, 34, NULL, '2026-12-28 19:01:20'),
(74, 38, 21, 22, 32, NULL, '2026-12-28 19:01:20'),
(75, 38, 21, 26, 33, NULL, '2026-12-28 19:01:20'),
(76, 38, 21, 25, 35, NULL, '2026-12-28 19:01:20'),
(77, 39, 23, 19, 31, NULL, '2026-12-28 19:01:49'),
(78, 39, 23, 32, 34, NULL, '2026-12-28 19:01:50'),
(79, 39, 23, 60, 32, NULL, '2026-12-28 19:01:50'),
(80, 39, 23, 53, 33, NULL, '2026-12-28 19:01:50'),
(81, 39, 23, 54, 35, NULL, '2026-12-28 19:01:50'),
(82, 40, 21, 17, 31, NULL, '2026-12-28 19:07:08'),
(83, 40, 21, 61, 36, NULL, '2026-12-28 19:07:08'),
(84, 40, 21, 24, 34, NULL, '2026-12-28 19:07:08'),
(85, 40, 21, 22, 32, NULL, '2026-12-28 19:07:09'),
(86, 40, 21, 26, 33, NULL, '2026-12-28 19:07:09'),
(87, 40, 21, 25, 35, NULL, '2026-12-28 19:07:09');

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

--
-- Dumping data for table `character_states`
--

INSERT INTO `character_states` (`id`, `character_id`, `name`, `description`, `display_order`, `created_at`, `updated_at`) VALUES
(40, 31, 'bare', NULL, 0, '2026-12-06 17:54:09', '2026-12-06 17:54:09'),
(41, 31, 'small setulae', NULL, 1, '2026-12-06 17:54:09', '2026-12-06 17:54:09'),
(42, 31, 'large seta with small setulae', NULL, 2, '2026-12-06 17:54:09', '2026-12-06 17:54:09'),
(43, 32, 'yellow', NULL, 0, '2026-12-06 17:54:56', '2026-12-06 17:54:56'),
(44, 32, 'brown', NULL, 1, '2026-12-06 17:54:56', '2026-12-06 17:54:56'),
(45, 33, 'two', NULL, 0, '2026-12-06 17:56:28', '2026-12-06 17:56:28'),
(46, 33, 'four', NULL, 1, '2026-12-06 17:56:28', '2026-12-06 17:56:28'),
(47, 36, 'bare', NULL, 0, '2026-12-06 18:16:59', '2026-12-06 18:16:59'),
(48, 36, 'small setulae', NULL, 1, '2026-12-06 18:16:59', '2026-12-06 18:16:59'),
(49, 36, 'large seta with small setulae', NULL, 2, '2026-12-06 18:16:59', '2026-12-06 18:16:59'),
(50, 36, 'two large setae and no small setulae', NULL, 3, '2026-12-06 18:16:59', '2026-12-06 18:16:59');

-- --------------------------------------------------------

--
-- Table structure for table `character_state_media`
--

CREATE TABLE `character_state_media` (
  `character_state_id` bigint(20) UNSIGNED NOT NULL,
  `media_asset_id` bigint(20) UNSIGNED NOT NULL,
  `caption` text DEFAULT NULL,
  `display_order` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `created_by_uid` varchar(128) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `description_media`
--

CREATE TABLE `description_media` (
  `description_id` bigint(20) UNSIGNED NOT NULL,
  `media_asset_id` bigint(20) UNSIGNED NOT NULL,
  `caption` text DEFAULT NULL,
  `display_order` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `created_by_uid` varchar(128) DEFAULT NULL,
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

--
-- Dumping data for table `description_specimens`
--

INSERT INTO `description_specimens` (`description_id`, `specimen_reference_id`, `reported_material_examined`, `directly_examined`, `notes`, `created_at`) VALUES
(31, 22, 0, 0, NULL, '2026-12-24 17:32:21'),
(34, 24, 0, 0, NULL, '2026-12-27 17:40:52'),
(34, 26, 0, 0, NULL, '2026-12-27 17:59:24'),
(34, 27, 0, 0, NULL, '2026-12-27 18:01:32'),
(35, 24, 0, 0, NULL, '2026-12-27 17:40:52'),
(35, 27, 0, 0, NULL, '2026-12-27 18:01:32'),
(37, 25, 0, 0, NULL, '2026-12-28 19:00:31'),
(38, 21, 0, 0, NULL, '2026-12-28 19:01:19'),
(39, 23, 0, 0, NULL, '2026-12-28 19:01:49'),
(40, 21, 0, 0, NULL, '2026-12-28 19:07:08');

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
  `author_credit` varchar(255) DEFAULT NULL,
  `published_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `identification_keys`
--

INSERT INTO `identification_keys` (`id`, `name`, `description`, `status`, `origin`, `source_publication_id`, `created_by_uid`, `author_credit`, `published_at`, `created_at`, `updated_at`) VALUES
(5, 'test dummy first', 'tst etst test', 'draft', 'new', NULL, 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'John M. Hash', NULL, '2026-12-28 18:59:56', '2026-12-28 19:14:30');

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

--
-- Dumping data for table `key_characters`
--

INSERT INTO `key_characters` (`key_id`, `character_id`, `display_order`, `notes`, `created_at`) VALUES
(5, 31, 1, NULL, '2026-12-28 18:59:57'),
(5, 32, 3, NULL, '2026-12-28 18:59:57'),
(5, 33, 2, NULL, '2026-12-28 18:59:57'),
(5, 34, 0, NULL, '2026-12-28 19:13:42');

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

--
-- Dumping data for table `key_descriptions`
--

INSERT INTO `key_descriptions` (`key_id`, `description_id`, `notes`, `created_at`) VALUES
(5, 31, NULL, '2026-12-28 18:59:57'),
(5, 34, NULL, '2026-12-28 18:59:57'),
(5, 37, NULL, '2026-12-28 19:05:54'),
(5, 39, NULL, '2026-12-28 19:05:54'),
(5, 40, NULL, '2026-12-28 19:08:29');

-- --------------------------------------------------------

--
-- Table structure for table `media_assets`
--

CREATE TABLE `media_assets` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `uuid` char(36) NOT NULL,
  `title` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `media_type` varchar(64) NOT NULL DEFAULT 'StillImage',
  `media_subtype` varchar(64) DEFAULT NULL,
  `subject_part` varchar(128) DEFAULT NULL,
  `subject_orientation` varchar(64) DEFAULT NULL,
  `subject_sex` varchar(32) DEFAULT NULL,
  `date_created` date DEFAULT NULL,
  `creator` varchar(255) DEFAULT NULL,
  `rights_holder` varchar(255) DEFAULT NULL,
  `license_uri` varchar(512) DEFAULT NULL,
  `rights_statement` text DEFAULT NULL,
  `credit_line` varchar(512) DEFAULT NULL,
  `source_reference` text DEFAULT NULL,
  `source_url` varchar(2048) DEFAULT NULL,
  `external_media_id` varchar(512) DEFAULT NULL,
  `derived_from_asset_id` bigint(20) UNSIGNED DEFAULT NULL,
  `public_use_status` enum('pending','approved','restricted') NOT NULL DEFAULT 'pending',
  `imaging_method` varchar(128) DEFAULT NULL,
  `metadata_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata_json`)),
  `created_by_uid` varchar(128) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `media_files`
--

CREATE TABLE `media_files` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `media_asset_id` bigint(20) UNSIGNED NOT NULL,
  `repository_key` varchar(64) NOT NULL,
  `storage_key` varchar(2048) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `file_role` varchar(32) NOT NULL DEFAULT 'original',
  `filename` varchar(512) DEFAULT NULL,
  `original_filename` varchar(512) DEFAULT NULL,
  `external_file_id` varchar(512) DEFAULT NULL,
  `external_revision` varchar(255) DEFAULT NULL,
  `mime_type` varchar(128) DEFAULT NULL,
  `width_px` int(10) UNSIGNED DEFAULT NULL,
  `height_px` int(10) UNSIGNED DEFAULT NULL,
  `size_bytes` bigint(20) UNSIGNED DEFAULT NULL,
  `sha256` char(64) DEFAULT NULL,
  `availability_status` enum('unverified','available','missing','unreachable') NOT NULL DEFAULT 'unverified',
  `last_checked_at` timestamp NULL DEFAULT NULL,
  `last_verified_at` timestamp NULL DEFAULT NULL,
  `created_by_uid` varchar(128) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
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

--
-- Dumping data for table `observation_states`
--

INSERT INTO `observation_states` (`observation_id`, `character_id`, `state_id`, `created_at`) VALUES
(36, 31, 41, '2026-12-24 17:32:21'),
(38, 32, 44, '2026-12-24 17:32:22'),
(49, 31, 42, '2026-12-27 23:08:05'),
(51, 32, 43, '2026-12-27 23:08:05'),
(51, 32, 44, '2026-12-27 23:08:05'),
(52, 33, 46, '2026-12-27 23:08:06'),
(54, 31, 42, '2026-12-27 18:30:06'),
(56, 32, 43, '2026-12-27 18:30:06'),
(57, 33, 46, '2026-12-27 18:30:06'),
(67, 31, 40, '2026-12-28 19:00:31'),
(69, 32, 44, '2026-12-28 19:00:31'),
(70, 33, 45, '2026-12-28 19:00:32'),
(72, 31, 42, '2026-12-28 19:01:19'),
(74, 32, 44, '2026-12-28 19:01:20'),
(75, 33, 45, '2026-12-28 19:01:20'),
(77, 31, 41, '2026-12-28 19:01:49'),
(79, 32, 44, '2026-12-28 19:01:50'),
(80, 33, 46, '2026-12-28 19:01:50'),
(82, 31, 42, '2026-12-28 19:07:08'),
(83, 36, 48, '2026-12-28 19:07:08'),
(85, 32, 44, '2026-12-28 19:07:09'),
(86, 33, 45, '2026-12-28 19:07:09');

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

--
-- Dumping data for table `species`
--

INSERT INTO `species` (`id`, `gbif_taxon_key`, `col_xr_taxon_key`, `genus`, `specific_epithet`, `species_status`, `working_name`, `notes`, `created_at`, `updated_at`) VALUES
(31, 9352132, '8CYB5', 'Myriophora', 'kungae', 'published', NULL, NULL, '2026-12-04 21:17:43', '2026-12-04 21:17:43'),
(32, 9324720, '8CYBY', 'Myriophora', 'smithi', 'published', NULL, NULL, '2026-12-04 21:18:10', '2026-12-04 21:18:10'),
(33, 9608828, '8CYC6', 'Myriophora', 'wellsorum', 'published', NULL, NULL, '2026-12-04 21:18:35', '2026-12-04 21:18:35'),
(34, NULL, NULL, 'Myriophora', 'sp. TEST-01', 'work_in_progress', NULL, NULL, '2026-12-04 21:29:40', '2026-12-04 21:29:40'),
(35, NULL, NULL, 'Myriophora', 'AlternativeToWellsorum', 'work_in_progress', NULL, NULL, '2026-12-06 18:15:17', '2026-12-06 18:15:17'),
(36, 9590847, '8CY9W', 'Myriophora', 'harwoodi', 'published', NULL, NULL, '2026-12-06 18:39:57', '2026-12-06 18:39:57'),
(37, 1548642, '7CVDQ', 'Trophodeinus', 'arizonensis', 'published', NULL, NULL, '2026-12-24 18:00:03', '2026-12-24 18:00:03');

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

--
-- Dumping data for table `species_descriptions`
--

INSERT INTO `species_descriptions` (`id`, `workspace_id`, `species_id`, `sex_scope`, `basis`, `interpretation_label`, `interpretation_type`, `attribution_text`, `derived_from_description_id`, `diagnosis`, `remarks`, `prepared_by_uid`, `created_at`, `updated_at`) VALUES
(31, 13, 31, 'female', 'new_observations', 'Testing Description Builder M kungae', 'synthesis', NULL, NULL, NULL, '', 'FQuQCTnfiwYVRnhTai66vqnA9L73', '2026-12-24 17:32:21', '2026-12-24 17:32:21'),
(34, 13, 36, 'female', 'new_observations', '', 'synthesis', NULL, NULL, NULL, '', 'FQuQCTnfiwYVRnhTai66vqnA9L73', '2026-12-27 17:40:52', '2026-12-27 17:40:52'),
(35, 13, 36, 'female', 'new_observations', 'M harwoodi duplicate 1', 'synthesis', NULL, 34, NULL, '', 'FQuQCTnfiwYVRnhTai66vqnA9L73', '2026-12-27 18:28:14', '2026-12-27 18:28:14'),
(37, 13, 34, 'female', 'new_observations', 'new sp Test 1', 'synthesis', NULL, NULL, NULL, '', 'FQuQCTnfiwYVRnhTai66vqnA9L73', '2026-12-28 19:00:31', '2026-12-28 19:00:31'),
(38, 13, 33, 'female', 'new_observations', 'M wellsorum', 'synthesis', NULL, NULL, NULL, '', 'FQuQCTnfiwYVRnhTai66vqnA9L73', '2026-12-28 19:01:19', '2026-12-28 19:01:19'),
(39, 13, 32, 'female', 'new_observations', 'M smithi', 'synthesis', NULL, NULL, NULL, '', 'FQuQCTnfiwYVRnhTai66vqnA9L73', '2026-12-28 19:01:49', '2026-12-28 19:01:49'),
(40, 14, 35, 'female', 'new_observations', 'Alt wellsorum', 'synthesis', NULL, NULL, NULL, '', 'FQuQCTnfiwYVRnhTai66vqnA9L73', '2026-12-28 19:07:08', '2026-12-28 19:07:08');

-- --------------------------------------------------------

--
-- Table structure for table `specimen_media`
--

CREATE TABLE `specimen_media` (
  `specimen_reference_id` bigint(20) UNSIGNED NOT NULL,
  `media_asset_id` bigint(20) UNSIGNED NOT NULL,
  `caption` text DEFAULT NULL,
  `display_order` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `created_by_uid` varchar(128) DEFAULT NULL,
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
  `numeric_min_decimal_places` tinyint(3) UNSIGNED DEFAULT NULL,
  `numeric_max_decimal_places` tinyint(3) UNSIGNED DEFAULT NULL,
  `observation_basis` enum('direct_exam','publication','other') NOT NULL DEFAULT 'direct_exam',
  `observed_by_uid` varchar(128) DEFAULT NULL,
  `attribution_text` varchar(255) DEFAULT NULL,
  `source_publication_id` bigint(20) UNSIGNED DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ;

--
-- Dumping data for table `specimen_observations`
--

INSERT INTO `specimen_observations` (`id`, `specimen_reference_id`, `character_id`, `numeric_min`, `numeric_max`, `numeric_min_decimal_places`, `numeric_max_decimal_places`, `observation_basis`, `observed_by_uid`, `attribution_text`, `source_publication_id`, `notes`, `created_at`, `updated_at`) VALUES
(17, 21, 31, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-15 02:59:12', '2026-12-15 02:59:12'),
(18, 22, 31, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-15 02:59:29', '2026-12-15 02:59:29'),
(19, 23, 31, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-15 02:59:39', '2026-12-15 02:59:39'),
(22, 21, 32, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-15 03:00:49', '2026-12-15 03:01:17'),
(24, 21, 34, 2.400000, 2.400000, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-15 03:02:08', '2026-12-15 03:02:08'),
(25, 21, 35, 4.000000, 5.600000, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-15 03:02:37', '2026-12-15 03:03:17'),
(26, 21, 33, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, 'some notes', '2026-12-15 03:02:56', '2026-12-15 03:02:56'),
(27, 22, 32, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'testing attribution', NULL, NULL, '2026-12-15 03:03:55', '2026-12-15 03:03:55'),
(30, 22, 35, 4.990000, 5.000000, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-15 03:34:03', '2026-12-15 03:34:03'),
(31, 22, 34, 4.990000, 4.990000, 2, 2, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-23 20:55:40', '2026-12-23 20:55:40'),
(32, 23, 34, 5.000000, 5.990000, 1, 2, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-23 20:55:59', '2026-12-23 20:55:59'),
(34, 24, 31, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:33:29', '2026-12-27 17:33:29'),
(35, 24, 34, 4.990000, 4.990000, 2, 2, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:33:59', '2026-12-27 17:33:59'),
(36, 24, 32, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:34:06', '2026-12-27 17:34:06'),
(37, 24, 33, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:34:13', '2026-12-27 17:34:13'),
(39, 24, 35, 4.130000, 4.130000, 2, 2, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:34:49', '2026-12-27 17:34:49'),
(40, 26, 31, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:39:44', '2026-12-27 17:39:44'),
(41, 26, 34, 4.550000, 4.550000, 2, 2, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:39:52', '2026-12-27 17:39:52'),
(42, 26, 32, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:39:59', '2026-12-27 17:39:59'),
(43, 26, 33, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:40:04', '2026-12-27 17:40:04'),
(44, 26, 35, 5.100000, 5.100000, 1, 1, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:40:14', '2026-12-27 17:40:14'),
(45, 27, 31, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:42:49', '2026-12-27 17:42:49'),
(46, 27, 34, 4.350000, 4.350000, 2, 2, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:42:56', '2026-12-27 17:42:56'),
(48, 27, 33, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:43:07', '2026-12-27 17:43:07'),
(49, 27, 35, 4.440000, 4.440000, 2, 2, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 17:43:16', '2026-12-27 17:43:16'),
(51, 27, 32, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 18:13:22', '2026-12-27 18:13:22'),
(52, 22, 33, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 22:50:37', '2026-12-27 22:50:37'),
(53, 23, 33, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 22:50:42', '2026-12-27 22:50:42'),
(54, 23, 35, 4.900000, 4.900000, 1, 1, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 22:50:53', '2026-12-27 22:50:53'),
(55, 25, 35, 3.780000, 3.780000, 2, 2, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 22:51:01', '2026-12-27 22:51:01'),
(56, 25, 33, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 22:51:06', '2026-12-27 22:51:06'),
(57, 25, 32, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 22:51:12', '2026-12-27 22:51:12'),
(58, 25, 34, 4.090000, 4.090000, 2, 2, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 22:51:23', '2026-12-27 22:51:23'),
(59, 25, 31, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 22:51:33', '2026-12-27 22:51:33'),
(60, 23, 32, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-27 22:51:38', '2026-12-27 22:51:38'),
(61, 21, 36, NULL, NULL, NULL, NULL, 'direct_exam', 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, NULL, NULL, '2026-12-28 19:06:20', '2026-12-28 19:06:20');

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

--
-- Dumping data for table `specimen_observation_states`
--

INSERT INTO `specimen_observation_states` (`specimen_observation_id`, `character_id`, `state_id`, `created_at`) VALUES
(17, 31, 42, '2026-12-15 02:59:12'),
(18, 31, 41, '2026-12-15 02:59:29'),
(19, 31, 41, '2026-12-15 02:59:39'),
(22, 32, 44, '2026-12-15 03:01:17'),
(26, 33, 45, '2026-12-15 03:02:56'),
(27, 32, 44, '2026-12-15 03:03:55'),
(34, 31, 42, '2026-12-27 17:33:29'),
(36, 32, 43, '2026-12-27 17:34:07'),
(37, 33, 46, '2026-12-27 17:34:13'),
(40, 31, 42, '2026-12-27 17:39:44'),
(42, 32, 44, '2026-12-27 17:39:59'),
(43, 33, 46, '2026-12-27 17:40:04'),
(45, 31, 42, '2026-12-27 17:42:50'),
(48, 33, 46, '2026-12-27 17:43:07'),
(51, 32, 44, '2026-12-27 18:13:23'),
(52, 33, 45, '2026-12-27 22:50:37'),
(53, 33, 46, '2026-12-27 22:50:42'),
(56, 33, 45, '2026-12-27 22:51:06'),
(57, 32, 44, '2026-12-27 22:51:13'),
(59, 31, 40, '2026-12-27 22:51:33'),
(60, 32, 44, '2026-12-27 22:51:39'),
(61, 36, 48, '2026-12-28 19:06:21');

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

--
-- Dumping data for table `specimen_references`
--

INSERT INTO `specimen_references` (`id`, `reference_type`, `gbif_occurrence_key`, `publication_id`, `institution_code`, `collection_code`, `catalog_number`, `specimen_label`, `notes`, `created_at`, `updated_at`) VALUES
(21, 'gbif', 1802551766, NULL, 'LACM', 'ENT', '307297', NULL, NULL, '2026-12-06 17:58:24', '2026-12-06 17:58:24'),
(22, 'gbif', 3417795479, NULL, 'LACM', 'ENT', '093601', NULL, NULL, '2026-12-06 17:59:09', '2026-12-06 17:59:09'),
(23, 'gbif', 3417827594, NULL, 'LACM', 'ENT', '239648', NULL, NULL, '2026-12-06 18:00:08', '2026-12-06 18:00:08'),
(24, 'gbif', 3417871478, NULL, 'LACM', 'ENT', '166197', NULL, NULL, '2026-12-06 18:40:36', '2026-12-06 18:40:36'),
(25, 'local', NULL, NULL, 'FAKE', 'ENT', '1234567', NULL, NULL, '2026-12-24 17:21:49', '2026-12-24 17:21:49'),
(26, 'gbif', 3417901633, NULL, 'LACM', 'ENT', '307234', NULL, NULL, '2026-12-27 17:37:43', '2026-12-27 17:37:43'),
(27, 'gbif', 3417818913, NULL, 'LACM', 'ENT', '307233', NULL, NULL, '2026-12-27 17:42:31', '2026-12-27 17:42:31');

-- --------------------------------------------------------

--
-- Table structure for table `taxon_media`
--

CREATE TABLE `taxon_media` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `media_asset_id` bigint(20) UNSIGNED NOT NULL,
  `scientific_name` varchar(255) NOT NULL,
  `taxon_rank` varchar(32) NOT NULL,
  `gbif_taxon_key` bigint(20) UNSIGNED DEFAULT NULL,
  `col_xr_key` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `species_id` bigint(20) UNSIGNED DEFAULT NULL,
  `caption` text DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `display_order` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `created_by_uid` varchar(128) DEFAULT NULL,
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

--
-- Dumping data for table `workspaces`
--

INSERT INTO `workspaces` (`id`, `name`, `description`, `owner_uid`, `visibility`, `created_at`, `updated_at`) VALUES
(13, 'Myriophora — Test Revision', NULL, 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'private', '2026-12-04 21:15:29', '2026-12-04 21:15:29'),
(14, 'Myriophora — Alternative Interpretation', NULL, 'FQuQCTnfiwYVRnhTai66vqnA9L73', 'private', '2026-12-04 21:15:56', '2026-12-04 21:15:56');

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

--
-- Dumping data for table `workspace_characters`
--

INSERT INTO `workspace_characters` (`workspace_id`, `character_id`, `display_order`, `created_at`) VALUES
(13, 31, 0, '2026-12-06 17:54:09'),
(13, 32, 0, '2026-12-06 17:54:57'),
(13, 33, 0, '2026-12-06 17:56:28'),
(13, 34, 0, '2026-12-06 17:56:50'),
(13, 35, 0, '2026-12-06 17:57:26'),
(14, 31, 0, '2026-12-06 18:16:13'),
(14, 32, 0, '2026-12-27 19:55:56'),
(14, 33, 0, '2026-12-27 19:54:59'),
(14, 34, 0, '2026-12-27 19:55:56'),
(14, 35, 0, '2026-12-06 18:18:02'),
(14, 36, 0, '2026-12-06 18:16:59');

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

--
-- Dumping data for table `workspace_species`
--

INSERT INTO `workspace_species` (`workspace_id`, `species_id`, `display_order`, `created_at`) VALUES
(13, 31, 0, '2026-12-04 21:17:43'),
(13, 32, 0, '2026-12-04 21:18:10'),
(13, 33, 0, '2026-12-04 21:18:35'),
(13, 34, 0, '2026-12-04 21:29:40'),
(13, 36, 0, '2026-12-06 18:39:57'),
(13, 37, 0, '2026-12-24 18:00:03'),
(14, 31, 0, '2026-12-06 18:03:08'),
(14, 32, 0, '2026-12-06 18:03:52'),
(14, 34, 0, '2026-12-06 18:04:02'),
(14, 35, 0, '2026-12-06 18:15:17'),
(14, 36, 0, '2026-12-27 18:31:31');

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
-- Dumping data for table `workspace_specimen_identifications`
--

INSERT INTO `workspace_specimen_identifications` (`workspace_id`, `specimen_reference_id`, `species_id`, `identified_by_uid`, `notes`, `created_at`, `updated_at`) VALUES
(13, 21, 33, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-06 17:58:24', '2026-12-06 17:58:35'),
(13, 22, 31, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-06 17:59:10', '2026-12-06 17:59:29'),
(13, 23, 32, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-06 18:00:08', '2026-12-06 18:00:12'),
(13, 24, 36, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-06 18:40:36', '2026-12-06 18:40:39'),
(13, 25, 34, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-24 17:21:49', '2026-12-24 17:21:49'),
(13, 26, 36, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-27 17:37:44', '2026-12-27 17:37:44'),
(13, 27, 36, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-27 17:42:31', '2026-12-27 17:42:31'),
(14, 21, 35, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-06 18:15:43', '2026-12-06 18:15:43'),
(14, 22, 31, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-06 18:13:02', '2026-12-06 18:13:02'),
(14, 23, 32, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-06 18:09:17', '2026-12-06 18:09:17'),
(14, 24, 36, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-27 18:47:51', '2026-12-27 18:47:51'),
(14, 26, 36, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-27 18:47:08', '2026-12-27 18:47:08'),
(14, 27, 36, 'FQuQCTnfiwYVRnhTai66vqnA9L73', NULL, '2026-12-27 18:46:52', '2026-12-27 18:46:52');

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
-- Indexes for table `character_media`
--
ALTER TABLE `character_media`
  ADD PRIMARY KEY (`character_id`,`media_asset_id`),
  ADD KEY `idx_character_media_asset` (`media_asset_id`);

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
-- Indexes for table `character_state_media`
--
ALTER TABLE `character_state_media`
  ADD PRIMARY KEY (`character_state_id`,`media_asset_id`),
  ADD KEY `idx_character_state_media_asset` (`media_asset_id`);

--
-- Indexes for table `description_media`
--
ALTER TABLE `description_media`
  ADD PRIMARY KEY (`description_id`,`media_asset_id`),
  ADD KEY `idx_description_media_asset` (`media_asset_id`);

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
-- Indexes for table `media_assets`
--
ALTER TABLE `media_assets`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_media_assets_uuid` (`uuid`),
  ADD KEY `idx_media_type` (`media_type`),
  ADD KEY `idx_media_subject_part` (`subject_part`),
  ADD KEY `idx_media_subject_orientation` (`subject_orientation`),
  ADD KEY `idx_media_public_use_status` (`public_use_status`),
  ADD KEY `fk_media_asset_derived_from` (`derived_from_asset_id`);

--
-- Indexes for table `media_files`
--
ALTER TABLE `media_files`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_media_files_asset` (`media_asset_id`),
  ADD KEY `idx_media_files_repository` (`repository_key`),
  ADD KEY `idx_media_files_role` (`file_role`),
  ADD KEY `idx_media_files_sha256` (`sha256`),
  ADD KEY `idx_media_files_availability` (`availability_status`);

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
-- Indexes for table `specimen_media`
--
ALTER TABLE `specimen_media`
  ADD PRIMARY KEY (`specimen_reference_id`,`media_asset_id`),
  ADD KEY `idx_specimen_media_asset` (`media_asset_id`);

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
-- Indexes for table `taxon_media`
--
ALTER TABLE `taxon_media`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_taxon_media_gbif` (`media_asset_id`,`gbif_taxon_key`),
  ADD UNIQUE KEY `uq_taxon_media_col_xr` (`media_asset_id`,`col_xr_key`),
  ADD UNIQUE KEY `uq_taxon_media_species` (`media_asset_id`,`species_id`),
  ADD KEY `idx_taxon_media_name` (`scientific_name`),
  ADD KEY `idx_taxon_media_rank` (`taxon_rank`),
  ADD KEY `idx_taxon_media_asset` (`media_asset_id`),
  ADD KEY `idx_taxon_media_gbif` (`gbif_taxon_key`),
  ADD KEY `idx_taxon_media_col_xr` (`col_xr_key`),
  ADD KEY `idx_taxon_media_species` (`species_id`);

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
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=37;

--
-- AUTO_INCREMENT for table `character_observations`
--
ALTER TABLE `character_observations`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `character_states`
--
ALTER TABLE `character_states`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=51;

--
-- AUTO_INCREMENT for table `identification_keys`
--
ALTER TABLE `identification_keys`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT for table `media_assets`
--
ALTER TABLE `media_assets`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=9;

--
-- AUTO_INCREMENT for table `media_files`
--
ALTER TABLE `media_files`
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
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=38;

--
-- AUTO_INCREMENT for table `species_descriptions`
--
ALTER TABLE `species_descriptions`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=41;

--
-- AUTO_INCREMENT for table `specimen_observations`
--
ALTER TABLE `specimen_observations`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `specimen_references`
--
ALTER TABLE `specimen_references`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=28;

--
-- AUTO_INCREMENT for table `taxon_media`
--
ALTER TABLE `taxon_media`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `workspaces`
--
ALTER TABLE `workspaces`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=15;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `character_media`
--
ALTER TABLE `character_media`
  ADD CONSTRAINT `fk_character_media_asset` FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets` (`id`),
  ADD CONSTRAINT `fk_character_media_character` FOREIGN KEY (`character_id`) REFERENCES `characters` (`id`);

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
-- Constraints for table `character_state_media`
--
ALTER TABLE `character_state_media`
  ADD CONSTRAINT `fk_character_state_media_asset` FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets` (`id`),
  ADD CONSTRAINT `fk_character_state_media_state` FOREIGN KEY (`character_state_id`) REFERENCES `character_states` (`id`);

--
-- Constraints for table `description_media`
--
ALTER TABLE `description_media`
  ADD CONSTRAINT `fk_description_media_asset` FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets` (`id`),
  ADD CONSTRAINT `fk_description_media_description` FOREIGN KEY (`description_id`) REFERENCES `species_descriptions` (`id`);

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
-- Constraints for table `media_assets`
--
ALTER TABLE `media_assets`
  ADD CONSTRAINT `fk_media_asset_derived_from` FOREIGN KEY (`derived_from_asset_id`) REFERENCES `media_assets` (`id`);

--
-- Constraints for table `media_files`
--
ALTER TABLE `media_files`
  ADD CONSTRAINT `fk_media_files_asset` FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets` (`id`);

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
-- Constraints for table `specimen_media`
--
ALTER TABLE `specimen_media`
  ADD CONSTRAINT `fk_specimen_media_asset` FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets` (`id`),
  ADD CONSTRAINT `fk_specimen_media_specimen` FOREIGN KEY (`specimen_reference_id`) REFERENCES `specimen_references` (`id`);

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
-- Constraints for table `taxon_media`
--
ALTER TABLE `taxon_media`
  ADD CONSTRAINT `fk_taxon_media_asset` FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets` (`id`),
  ADD CONSTRAINT `fk_taxon_media_species` FOREIGN KEY (`species_id`) REFERENCES `species` (`id`);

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
