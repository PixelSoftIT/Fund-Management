-- Community Giving Platform: database schema (MySQL 8 / TiDB). Structure only, no data.
-- The app creates and upgrades these tables itself on start (ensureSchema), so this file is optional:
-- use it to set up the database by hand, review the structure, or hand it to a DBA.
-- Usage:  mysql -h HOST -P PORT -u USER -p DATABASE < database/schema.sql
-- The first admin account is created on first start from ADMIN_EMAIL / ADMIN_PASSWORD.
-- Generated 2026-12-10 from the current schema (includes attendance, refreshment roster, membership counter).

CREATE TABLE IF NOT EXISTS `attendance_records` (
  `id` int NOT NULL AUTO_INCREMENT,
  `sessionId` int NOT NULL,
  `studentCode` varchar(32) NOT NULL,
  `scannedAtUtc` datetime(3) NOT NULL,
  `scannedOutAtUtc` datetime(3) DEFAULT NULL,
  `outMethod` varchar(16) DEFAULT NULL,
  `method` varchar(16) NOT NULL,
  `recordedByUserId` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_ar_session` (`sessionId`),
  KEY `ix_ar_code` (`studentCode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `attendance_sessions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `programTermId` int NOT NULL,
  `sessionDate` date NOT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_as_term_date` (`programTermId`,`sessionDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `userId` varchar(64) NOT NULL,
  `userEmail` varchar(255) NOT NULL,
  `action` varchar(100) NOT NULL,
  `entityType` varchar(100) NOT NULL,
  `entityId` varchar(64) DEFAULT NULL,
  `details` text,
  `ipAddress` varchar(64) DEFAULT NULL,
  `timestampUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_audit_time` (`timestampUtc`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `contacts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `firstName` varchar(255) NOT NULL,
  `lastName` varchar(255) NOT NULL,
  `email` varchar(255) DEFAULT NULL,
  `phone` varchar(64) DEFAULT NULL,
  `notes` text,
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `donations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `amount` decimal(14,2) NOT NULL,
  `currency` varchar(10) NOT NULL DEFAULT 'aud',
  `createdAtUtc` datetime(3) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'Pending',
  `isRecurring` tinyint(1) NOT NULL DEFAULT '0',
  `isAnonymous` tinyint(1) NOT NULL DEFAULT '0',
  `notes` text,
  `stripePaymentIntentId` varchar(255) DEFAULT NULL,
  `stripeChargeId` varchar(255) DEFAULT NULL,
  `receiptUrl` text,
  `fundId` int NOT NULL,
  `memberId` int DEFAULT NULL,
  `donorName` varchar(255) NOT NULL,
  `donorEmail` varchar(255) NOT NULL,
  `donorPhone` varchar(64) DEFAULT NULL,
  `eventId` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_donations_fund` (`fundId`),
  KEY `ix_donations_member` (`memberId`),
  KEY `ix_donations_intent` (`stripePaymentIntentId`),
  KEY `ix_donations_created` (`createdAtUtc`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `enrolment_fee_schedules` (
  `id` int NOT NULL AUTO_INCREMENT,
  `programTermId` int NOT NULL,
  `membershipFee` decimal(12,2) NOT NULL,
  `activityFeePerChild` decimal(12,2) NOT NULL,
  `activityFeeMultiChildTotal` decimal(12,2) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ux_efs_term` (`programTermId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `event_projects` (
  `eventId` int NOT NULL,
  `projectId` int NOT NULL,
  PRIMARY KEY (`eventId`,`projectId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `event_registrations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `eventId` int NOT NULL,
  `memberId` int DEFAULT NULL,
  `attendeeName` varchar(255) NOT NULL,
  `attendeeEmail` varchar(255) NOT NULL,
  `attendeePhone` varchar(64) DEFAULT NULL,
  `guestCount` int NOT NULL DEFAULT '1',
  `status` varchar(30) NOT NULL DEFAULT 'Registered',
  `registeredAtUtc` datetime(3) NOT NULL,
  `donationId` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_evreg_event` (`eventId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `events` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(255) NOT NULL,
  `description` text NOT NULL,
  `startUtc` datetime(3) NOT NULL,
  `endUtc` datetime(3) DEFAULT NULL,
  `location` varchar(500) NOT NULL,
  `ticketPrice` decimal(12,2) DEFAULT NULL,
  `capacity` int DEFAULT NULL,
  `openToPublic` tinyint(1) NOT NULL DEFAULT '1',
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `linkedFundId` int DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `expenses` (
  `id` int NOT NULL AUTO_INCREMENT,
  `description` varchar(500) NOT NULL,
  `category` varchar(100) NOT NULL DEFAULT 'General',
  `amount` decimal(14,2) NOT NULL,
  `vendor` varchar(255) DEFAULT NULL,
  `expenseDate` date NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'Pending',
  `receiptUrl` text,
  `projectId` int DEFAULT NULL,
  `fundId` int DEFAULT NULL,
  `submittedByUserId` varchar(64) NOT NULL,
  `approvedByUserId` varchar(64) DEFAULT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  `approvedAtUtc` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_expenses_project` (`projectId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `funds` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `description` text NOT NULL,
  `category` varchar(100) NOT NULL DEFAULT 'General',
  `goalAmount` decimal(14,2) DEFAULT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `allowNonMemberDonations` tinyint(1) NOT NULL DEFAULT '1',
  `createdAtUtc` datetime(3) NOT NULL,
  `endDateUtc` datetime(3) DEFAULT NULL,
  `projectId` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_funds_project` (`projectId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `households` (
  `id` int NOT NULL AUTO_INCREMENT,
  `householdName` varchar(255) NOT NULL,
  `address` varchar(500) NOT NULL,
  `city` varchar(255) NOT NULL,
  `postalCode` varchar(32) NOT NULL,
  `notes` text,
  `joinedDateUtc` datetime(3) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'Active',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `income_entries` (
  `id` int NOT NULL AUTO_INCREMENT,
  `source` varchar(255) NOT NULL,
  `description` text,
  `amount` decimal(14,2) NOT NULL,
  `incomeDate` date NOT NULL,
  `method` varchar(20) NOT NULL DEFAULT 'Cash',
  `projectId` int DEFAULT NULL,
  `fundId` int DEFAULT NULL,
  `recordedByUserId` varchar(64) NOT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_income_project` (`projectId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `invoice_line_items` (
  `id` int NOT NULL AUTO_INCREMENT,
  `invoiceId` int NOT NULL,
  `description` varchar(500) NOT NULL,
  `quantity` int NOT NULL DEFAULT '1',
  `unitPrice` decimal(14,2) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_ili_invoice` (`invoiceId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `invoices` (
  `id` int NOT NULL AUTO_INCREMENT,
  `invoiceNumber` varchar(40) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'Draft',
  `memberId` int DEFAULT NULL,
  `contactId` int DEFAULT NULL,
  `billToName` varchar(255) NOT NULL,
  `billToEmail` varchar(255) NOT NULL,
  `issueDate` date NOT NULL,
  `dueDate` date NOT NULL,
  `notes` text,
  `fundId` int DEFAULT NULL,
  `projectId` int DEFAULT NULL,
  `stripePaymentLinkUrl` text,
  `stripePaymentLinkId` varchar(255) DEFAULT NULL,
  `paidByDonationId` int DEFAULT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  `sentAtUtc` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `meeting_attendees` (
  `id` int NOT NULL AUTO_INCREMENT,
  `meetingId` int NOT NULL,
  `memberId` int DEFAULT NULL,
  `name` varchar(255) NOT NULL,
  `attended` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `ix_ma_meeting` (`meetingId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `meetings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(255) NOT NULL,
  `type` varchar(20) NOT NULL DEFAULT 'General',
  `status` varchar(20) NOT NULL DEFAULT 'Scheduled',
  `scheduledAtUtc` datetime(3) NOT NULL,
  `location` varchar(500) NOT NULL,
  `agendaText` text,
  `minutesText` text,
  `minutesRecordedByUserId` varchar(64) DEFAULT NULL,
  `minutesRecordedAtUtc` datetime(3) DEFAULT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `members` (
  `id` int NOT NULL AUTO_INCREMENT,
  `firstName` varchar(255) NOT NULL,
  `lastName` varchar(255) NOT NULL,
  `email` varchar(255) NOT NULL,
  `phone` varchar(64) NOT NULL,
  `dateOfBirth` date DEFAULT NULL,
  `roleInHousehold` varchar(30) NOT NULL DEFAULT 'Adult',
  `joinedDateUtc` datetime(3) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'Active',
  `householdId` int NOT NULL,
  `applicationUserId` char(36) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_members_household` (`householdId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `membership_counter` (
  `id` int NOT NULL,
  `nextValue` int NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `notification_deliveries` (
  `id` int NOT NULL AUTO_INCREMENT,
  `notificationId` int NOT NULL,
  `recipientName` varchar(255) NOT NULL,
  `email` varchar(255) DEFAULT NULL,
  `phone` varchar(64) DEFAULT NULL,
  `channel` varchar(10) NOT NULL,
  `status` varchar(20) NOT NULL,
  `errorMessage` text,
  `deliveredAtUtc` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_nd_notification` (`notificationId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `notification_group_recipients` (
  `id` int NOT NULL AUTO_INCREMENT,
  `notificationGroupId` int NOT NULL,
  `memberId` int DEFAULT NULL,
  `contactId` int DEFAULT NULL,
  `email` varchar(255) DEFAULT NULL,
  `phone` varchar(64) DEFAULT NULL,
  `displayName` varchar(255) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_ngr_group` (`notificationGroupId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `notification_groups` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `description` text,
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `category` varchar(20) NOT NULL,
  `channel` varchar(10) NOT NULL,
  `subject` varchar(500) NOT NULL,
  `body` text NOT NULL,
  `status` varchar(20) NOT NULL,
  `notificationGroupId` int DEFAULT NULL,
  `sentByUserId` varchar(64) NOT NULL,
  `sentAtUtc` datetime(3) DEFAULT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  `recipientCount` int NOT NULL DEFAULT '0',
  `failureCount` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `organization_settings` (
  `id` int NOT NULL,
  `name` varchar(255) NOT NULL,
  `shortName` varchar(255) DEFAULT NULL,
  `type` varchar(40) NOT NULL,
  `tagline` varchar(500) NOT NULL,
  `contactEmail` varchar(255) NOT NULL,
  `contactPhone` varchar(64) NOT NULL,
  `address` varchar(500) NOT NULL,
  `logoUrl` text,
  `currency` varchar(10) NOT NULL,
  `programsLabel` varchar(255) NOT NULL,
  `programsEnabled` tinyint(1) NOT NULL DEFAULT '1',
  `receiptFooterText` text NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `password_reset_tokens` (
  `id` int NOT NULL AUTO_INCREMENT,
  `userId` char(36) NOT NULL,
  `tokenHash` varchar(128) NOT NULL,
  `expiresAtUtc` datetime(3) NOT NULL,
  `usedAtUtc` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_reset_hash` (`tokenHash`),
  KEY `ix_reset_user` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `program_classes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `schoolType` varchar(20) NOT NULL,
  `sortOrder` int NOT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `program_enrolment_children` (
  `id` int NOT NULL AUTO_INCREMENT,
  `programEnrolmentId` int NOT NULL,
  `position` int NOT NULL,
  `enrolDhammaSchool` tinyint(1) NOT NULL DEFAULT '0',
  `enrolSinhalaSchool` tinyint(1) NOT NULL DEFAULT '0',
  `studentStatus` varchar(20) DEFAULT NULL,
  `givenNames` varchar(255) NOT NULL,
  `familyName` varchar(255) NOT NULL,
  `dateOfBirth` date DEFAULT NULL,
  `gender` varchar(20) DEFAULT NULL,
  `daySchoolName` varchar(255) DEFAULT NULL,
  `yearLevel` varchar(100) DEFAULT NULL,
  `residentialStatus` varchar(100) DEFAULT NULL,
  `residentialStatusOther` varchar(255) DEFAULT NULL,
  `childAddress` varchar(500) DEFAULT NULL,
  `childSuburb` varchar(255) DEFAULT NULL,
  `childPostcode` varchar(32) DEFAULT NULL,
  `medicalPlanNotes` text,
  `studentCode` varchar(32) DEFAULT NULL,
  `sinhalaCurrentlyEnrolledElsewhere` tinyint(1) DEFAULT NULL,
  `sinhalaCurrentSchool` varchar(255) DEFAULT NULL,
  `sinhalaEverEnrolledElsewhere` tinyint(1) DEFAULT NULL,
  `sinhalaPreviousSchool` varchar(255) DEFAULT NULL,
  `hasMedicalCondition` tinyint(1) NOT NULL DEFAULT '0',
  `medicalCondition` text,
  `medicalPlanAttached` tinyint(1) NOT NULL DEFAULT '0',
  `onMedication` tinyint(1) NOT NULL DEFAULT '0',
  `medicationDetails` text,
  `consentEvents` tinyint(1) NOT NULL DEFAULT '0',
  `consentPhotos` tinyint(1) NOT NULL DEFAULT '0',
  `dhammaSchoolClass` varchar(255) DEFAULT NULL,
  `sinhalaSchoolClass` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_pec_enrolment` (`programEnrolmentId`),
  KEY `ix_pec_code` (`studentCode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `program_enrolments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `programTermId` int NOT NULL,
  `status` varchar(20) NOT NULL,
  `householdId` int DEFAULT NULL,
  `contactId` int DEFAULT NULL,
  `guardian1Name` varchar(255) NOT NULL,
  `guardian1Phone` varchar(64) DEFAULT NULL,
  `guardian1Email` varchar(255) DEFAULT NULL,
  `guardian2Name` varchar(255) DEFAULT NULL,
  `guardian2Phone` varchar(64) DEFAULT NULL,
  `guardian2Email` varchar(255) DEFAULT NULL,
  `homeAddress` varchar(500) DEFAULT NULL,
  `suburb` varchar(255) DEFAULT NULL,
  `postcode` varchar(32) DEFAULT NULL,
  `emergencyContactName` varchar(255) DEFAULT NULL,
  `emergencyContactMobile` varchar(64) DEFAULT NULL,
  `emergencyContactRelationship` varchar(255) DEFAULT NULL,
  `emergencyContact2Name` varchar(255) DEFAULT NULL,
  `emergencyContact2Mobile` varchar(64) DEFAULT NULL,
  `emergencyContact2Relationship` varchar(255) DEFAULT NULL,
  `enrolledBy` varchar(255) DEFAULT NULL,
  `agreementAccepted` tinyint(1) NOT NULL DEFAULT '0',
  `agreementName` varchar(255) DEFAULT NULL,
  `agreementDate` date DEFAULT NULL,
  `membershipNumber` varchar(100) DEFAULT NULL,
  `lifeMembershipNumber` varchar(100) DEFAULT NULL,
  `memberType` varchar(20) DEFAULT NULL,
  `guardian2Address` varchar(255) DEFAULT NULL,
  `guardian2Suburb` varchar(100) DEFAULT NULL,
  `guardian2Postcode` varchar(10) DEFAULT NULL,
  `guardiansSameAddress` tinyint(1) NOT NULL DEFAULT 1,
  `membershipIncomeId` int DEFAULT NULL,
  `activityIncomeId` int DEFAULT NULL,
  `membershipFeePaid` tinyint(1) NOT NULL DEFAULT '0',
  `membershipFeePaidDate` date DEFAULT NULL,
  `activityFeePaid` tinyint(1) NOT NULL DEFAULT '0',
  `activityFeePaidDate` date DEFAULT NULL,
  `officeComment` text,
  `createdAtUtc` datetime(3) NOT NULL,
  `updatedAtUtc` datetime(3) DEFAULT NULL,
  `createdByUserId` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_pe_term` (`programTermId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `program_levels` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `sortOrder` int NOT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `program_participants` (
  `id` int NOT NULL AUTO_INCREMENT,
  `firstName` varchar(255) NOT NULL,
  `lastName` varchar(255) NOT NULL,
  `dateOfBirth` date NOT NULL,
  `programGroup` varchar(255) NOT NULL,
  `allergiesOrNotes` text,
  `parentContactEmail` varchar(255) NOT NULL,
  `parentContactPhone` varchar(64) NOT NULL,
  `enrolledDateUtc` datetime(3) NOT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `householdId` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_participants_household` (`householdId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `program_registration_batches` (
  `id` int NOT NULL AUTO_INCREMENT,
  `programTermId` int NOT NULL,
  `householdId` int NOT NULL,
  `registeredByMemberId` int NOT NULL,
  `totalAmount` decimal(12,2) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'Pending',
  `stripePaymentIntentId` varchar(255) DEFAULT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  `paidAtUtc` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_prb_intent` (`stripePaymentIntentId`),
  KEY `ix_prb_household` (`householdId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `program_registration_children` (
  `id` int NOT NULL AUTO_INCREMENT,
  `batchId` int NOT NULL,
  `programTermId` int NOT NULL,
  `firstName` varchar(255) NOT NULL,
  `lastName` varchar(255) NOT NULL,
  `dateOfBirth` date NOT NULL,
  `programGroup` varchar(255) NOT NULL,
  `allergiesOrNotes` text,
  `childPositionInFamily` int NOT NULL,
  `baseFee` decimal(12,2) NOT NULL,
  `discountPercentApplied` decimal(5,2) NOT NULL,
  `feeCharged` decimal(12,2) NOT NULL,
  `programParticipantId` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_prc_batch` (`batchId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `enrolment_payments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `programEnrolmentId` int NOT NULL,
  `membershipAmount` decimal(12,2) NOT NULL DEFAULT '0.00',
  `activityAmount` decimal(12,2) NOT NULL DEFAULT '0.00',
  `totalAmount` decimal(12,2) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'Pending',
  `stripePaymentIntentId` varchar(255) DEFAULT NULL,
  `payerEmail` varchar(255) DEFAULT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  `paidAtUtc` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_enp_enrolment` (`programEnrolmentId`),
  KEY `ix_enp_intent` (`stripePaymentIntentId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `life_members` (
  `id` int NOT NULL AUTO_INCREMENT,
  `lifeMemberNumber` varchar(100) NOT NULL,
  `fullName` varchar(255) DEFAULT NULL,
  `email` varchar(255) DEFAULT NULL,
  `phone` varchar(64) DEFAULT NULL,
  `address` varchar(500) DEFAULT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ux_life_number` (`lifeMemberNumber`),
  KEY `ix_life_email` (`email`)
);

CREATE TABLE IF NOT EXISTS `program_terms` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `startDate` date NOT NULL,
  `endDate` date NOT NULL,
  `feePerChild` decimal(12,2) NOT NULL,
  `isOpenForRegistration` tinyint(1) NOT NULL DEFAULT '1',
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `projects` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `description` text NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'Planned',
  `budget` decimal(14,2) DEFAULT NULL,
  `startDate` date DEFAULT NULL,
  `targetCompletionDate` date DEFAULT NULL,
  `completedDate` date DEFAULT NULL,
  `managerName` varchar(255) DEFAULT NULL,
  `managerContact` varchar(255) DEFAULT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `receipts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `receiptNumber` varchar(40) NOT NULL,
  `donationId` int DEFAULT NULL,
  `invoiceId` int DEFAULT NULL,
  `issuedAtUtc` datetime(3) NOT NULL,
  `emailedSuccessfully` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `refresh_tokens` (
  `id` int NOT NULL AUTO_INCREMENT,
  `userId` char(36) NOT NULL,
  `tokenHash` varchar(128) NOT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  `expiresAtUtc` datetime(3) NOT NULL,
  `revokedAtUtc` datetime(3) DEFAULT NULL,
  `replacedByTokenHash` varchar(128) DEFAULT NULL,
  `createdByIp` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_refresh_hash` (`tokenHash`),
  KEY `ix_refresh_user` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `refreshment_roster` (
  `id` int NOT NULL AUTO_INCREMENT,
  `programTermId` int NOT NULL,
  `sessionDate` date NOT NULL,
  `enrolmentId` int DEFAULT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'Scheduled',
  `notes` varchar(500) DEFAULT NULL,
  `reminderSentAtUtc` datetime(3) DEFAULT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_rr_term_date` (`programTermId`,`sessionDate`),
  KEY `ix_rr_enrolment` (`enrolmentId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `sibling_discount_tiers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `childPosition` int NOT NULL,
  `discountPercent` decimal(5,2) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `user_roles` (
  `userId` char(36) NOT NULL,
  `role` varchar(40) NOT NULL,
  PRIMARY KEY (`userId`,`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS `users` (
  `id` char(36) NOT NULL,
  `email` varchar(255) NOT NULL,
  `passwordHash` varchar(255) NOT NULL,
  `fullName` varchar(255) NOT NULL,
  `phoneNumber` varchar(64) DEFAULT NULL,
  `phoneNumber2` varchar(64) DEFAULT NULL,
  `isActive` tinyint(1) NOT NULL DEFAULT '1',
  `memberId` int DEFAULT NULL,
  `failedAccessCount` int NOT NULL DEFAULT '0',
  `lockoutEndUtc` datetime(3) DEFAULT NULL,
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ux_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;



CREATE TABLE IF NOT EXISTS `news_posts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `category` varchar(16) NOT NULL DEFAULT 'News',
  `title` varchar(255) NOT NULL,
  `body` text NOT NULL,
  `imageUrl` varchar(1000) DEFAULT NULL,
  `publishedOn` date DEFAULT NULL,
  `isPublished` tinyint(1) NOT NULL DEFAULT '1',
  `createdAtUtc` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_news_published` (`isPublished`,`publishedOn`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
