-- ============================================================================
-- Community Giving - TEST DATA SET (MySQL / TiDB)
-- ============================================================================
-- Part 1: sample temple data (households, members, funds, events, donations, invoices,
--         expenses, meetings, news, Sunday School terms and enrolments).
-- Part 2: three test logins (see the end of this file).
--
-- Run in the TiDB SQL Editor with ALL lines selected. The app must have started once so the
-- tables exist. Safe to run again: it clears the sample tables and reloads them, and it resets
-- the three test accounts. FOR TESTING ONLY: do not leave these passwords on a live system.
--
--   support@pixelsoft.com.au   Admin (all roles)             KeyTemple@2026
--   parent.test@example.org    Member, linked to the Perera family (Nimal Perera)   Parent@Test2026
--   staff.test@example.org     Secretary + Treasurer + Program Coordinator          Staff@Test2026
-- ============================================================================
USE communitygiving;

-- ============================================================================
-- Sample data set for Dhamma Sarana Temple (Keysborough, VIC)  -  MySQL / TiDB version
-- ============================================================================
-- Load it with:   npm run seed        (from the backend folder; uses DATABASE_URL)
-- Safe to re-run: it clears the sample tables and loads the same data again.
-- It does NOT touch user accounts (users, user_roles, refresh tokens).
--
-- Organization details (name/address/phone) are the temple's real, publicly
-- listed contact info. All member/household names below are fictional -
-- generated to populate the demo, not real congregant records.
--
-- Dates: Poson (18 June 2027) and Esala (18 July 2027) Poya dates are taken from
-- Sri Lanka's published 2027 public holiday calendar. The Vesak and Katina Pinkama
-- dates are reasonable estimates - please confirm them in the Events tab.
-- ============================================================================

-- Make sure the settings row exists (the app creates it at start-up; this makes the script work on a database
-- that only has the tables).
INSERT IGNORE INTO organization_settings (id, name, type, tagline, contactEmail, contactPhone, address, currency, programsLabel, programsEnabled, receiptFooterText)
VALUES (1, 'Dhamma Sarana Temple Community', 'Temple', '', '', '', '', 'aud', 'Programs', 1, '');

UPDATE organization_settings SET
  name = 'Dhamma Sarana Temple Community',
  shortName = 'Dhamma Sarana Temple',
  type = 'Temple',
  tagline = 'Theravada Buddhist temple serving the Sri Lankan community of Victoria',
  contactEmail = 'info@dhammasarana.org.au',
  contactPhone = '(03) 9799 3858',
  address = '329-335 Greens Road, Keysborough VIC 3173, Australia',
  currency = 'aud',
  programsLabel = 'Daham Pasala (Sunday Dhamma School)',
  programsEnabled = 1
WHERE id = 1;

TRUNCATE TABLE program_enrolment_children;
TRUNCATE TABLE program_enrolments;
TRUNCATE TABLE enrolment_fee_schedules;
TRUNCATE TABLE program_classes;
TRUNCATE TABLE program_registration_children;
TRUNCATE TABLE program_registration_batches;
TRUNCATE TABLE sibling_discount_tiers;
TRUNCATE TABLE program_terms;
TRUNCATE TABLE program_levels;
TRUNCATE TABLE meeting_attendees;
TRUNCATE TABLE meetings;
TRUNCATE TABLE income_entries;
TRUNCATE TABLE expenses;
TRUNCATE TABLE invoice_line_items;
TRUNCATE TABLE invoices;
TRUNCATE TABLE receipts;
TRUNCATE TABLE contacts;
TRUNCATE TABLE event_projects;
TRUNCATE TABLE event_registrations;
TRUNCATE TABLE events;
TRUNCATE TABLE donations;
TRUNCATE TABLE funds;
TRUNCATE TABLE projects;
TRUNCATE TABLE program_participants;
TRUNCATE TABLE members;
TRUNCATE TABLE households;
DELETE FROM notification_group_recipients WHERE notificationGroupId IN (SELECT id FROM (SELECT id FROM notification_groups WHERE name LIKE 'Daham Pasala%families%') x);
DELETE FROM notification_groups WHERE name LIKE 'Daham Pasala%families%';

INSERT INTO households (householdName, address, city, postalCode, notes, joinedDateUtc, status) VALUES
('Perera Family', '12 Lotus Cl', 'Keysborough', '3173', NULL, DATE_SUB(NOW(3), INTERVAL 8 YEAR), 'Active'),
('Fernando Family', '45 Springvale Rd', 'Dandenong', '3175', NULL, DATE_SUB(NOW(3), INTERVAL 6 YEAR), 'Active'),
('Wickramasinghe Family', '8 Heatherton Rd', 'Springvale', '3171', 'Long-serving temple committee family', DATE_SUB(NOW(3), INTERVAL 12 YEAR), 'Active'),
('Gunawardena Family', '21 Cheltenham Rd', 'Noble Park', '3174', NULL, DATE_SUB(NOW(3), INTERVAL 4 YEAR), 'Active'),
('Jayasuriya Family', '33 Clayton Rd', 'Clayton', '3168', NULL, DATE_SUB(NOW(3), INTERVAL 2 YEAR), 'Active'),
('Bandara Family', '5 Jells Rd', 'Wheelers Hill', '3150', NULL, DATE_SUB(NOW(3), INTERVAL 9 YEAR), 'Active');

INSERT INTO members (firstName, lastName, email, phone, dateOfBirth, roleInHousehold, joinedDateUtc, status, householdId, applicationUserId) VALUES
('Nimal', 'Perera', 'nimal.perera@example.com', '0412 001 001', '1975-03-11', 'HeadOfHousehold', DATE_SUB(NOW(3), INTERVAL 8 YEAR), 'Active', 1, NULL),
('Chandrika', 'Perera', 'chandrika.perera@example.com', '0412 001 002', '1977-08-22', 'Spouse', DATE_SUB(NOW(3), INTERVAL 8 YEAR), 'Active', 1, NULL),
('Sunil', 'Fernando', 'sunil.fernando@example.com', '0412 001 003', '1980-01-05', 'HeadOfHousehold', DATE_SUB(NOW(3), INTERVAL 6 YEAR), 'Active', 2, NULL),
('Kumari', 'Wickramasinghe', 'kumari.wickramasinghe@example.com', '0412 001 004', '1968-11-30', 'BoardMember', DATE_SUB(NOW(3), INTERVAL 12 YEAR), 'Active', 3, NULL),
('Ranjith', 'Wickramasinghe', 'ranjith.wickramasinghe@example.com', '0412 001 005', '1966-06-14', 'Spouse', DATE_SUB(NOW(3), INTERVAL 12 YEAR), 'Active', 3, NULL),
('Priyantha', 'Gunawardena', 'priyantha.gunawardena@example.com', '0412 001 006', '1982-09-19', 'HeadOfHousehold', DATE_SUB(NOW(3), INTERVAL 4 YEAR), 'Active', 4, NULL),
('Malini', 'Gunawardena', 'malini.gunawardena@example.com', '0412 001 007', '1984-04-27', 'Volunteer', DATE_SUB(NOW(3), INTERVAL 4 YEAR), 'Active', 4, NULL),
('Asela', 'Jayasuriya', 'asela.jayasuriya@example.com', '0412 001 008', '1990-12-02', 'HeadOfHousehold', DATE_SUB(NOW(3), INTERVAL 2 YEAR), 'Active', 5, NULL),
('Dilani', 'Bandara', 'dilani.bandara@example.com', '0412 001 009', '1972-02-17', 'BoardMember', DATE_SUB(NOW(3), INTERVAL 9 YEAR), 'Active', 6, NULL),
('Chaminda', 'Bandara', 'chaminda.bandara@example.com', '0412 001 010', '1970-07-08', 'Volunteer', DATE_SUB(NOW(3), INTERVAL 9 YEAR), 'Active', 6, NULL);

INSERT INTO projects (name, description, status, budget, startDate, targetCompletionDate, completedDate, managerName, managerContact, isActive, createdAtUtc) VALUES
('Building Renovation', 'Renovation of the main shrine hall and Dhamma school classrooms.', 'InProgress', 65000.00, '2026-06-01', '2027-04-30', NULL, 'Kumari Wickramasinghe', 'kumari.wickramasinghe@example.com', true, DATE_SUB(NOW(3), INTERVAL 4 MONTH)),
('CCTV Camera Installation', 'Security camera coverage for the temple grounds, car park, and shrine room entrances.', 'InProgress', 6500.00, '2026-07-15', '2026-10-31', NULL, 'Sunil Fernando', 'sunil.fernando@example.com', true, DATE_SUB(NOW(3), INTERVAL 3 MONTH)),
('Wesak Poya Decorations', 'Lanterns, buntings, and lighting for the Vesak full moon celebrations.', 'Planned', 3500.00, '2027-03-01', '2027-05-20', NULL, 'Malini Gunawardena', 'malini.gunawardena@example.com', true, DATE_SUB(NOW(3), INTERVAL 2 WEEK)),
('Working Bee Program', 'Ongoing volunteer working bee sessions for grounds maintenance and general upkeep — see the Meetings section for individual scheduled dates.', 'InProgress', 1200.00, '2026-05-01', NULL, NULL, 'Chaminda Bandara', 'chaminda.bandara@example.com', true, DATE_SUB(NOW(3), INTERVAL 5 MONTH)),
('Buddha Statue Construction', 'Commissioning and installation of a new Buddha statue for the main shrine hall.', 'Planned', 28000.00, '2027-01-01', '2027-09-30', NULL, 'Dilani Bandara', 'dilani.bandara@example.com', true, DATE_SUB(NOW(3), INTERVAL 1 MONTH)),
('Bodhi Tree (Bodhiya) Shrine', 'Development of the Bodhi tree shrine area, including an online Bodhi Puja offering option for devotees who can''t attend in person.', 'InProgress', 4000.00, '2026-08-01', '2027-01-31', NULL, 'Nimal Perera', 'nimal.perera@example.com', true, DATE_SUB(NOW(3), INTERVAL 2 MONTH));

INSERT INTO funds (name, description, category, goalAmount, isActive, allowNonMemberDonations, createdAtUtc, endDateUtc, projectId) VALUES
('Building Renovation Fund', 'Supports the shrine hall and classroom renovation.', 'Building', 65000.00, 1, 1, DATE_SUB(NOW(3), INTERVAL 4 MONTH), NULL, 1);
INSERT INTO funds (name, description, category, goalAmount, isActive, allowNonMemberDonations, createdAtUtc, endDateUtc, projectId) VALUES
('CCTV Security Fund', 'Covers cameras, cabling, and installation labour.', 'Building', 6500.00, 1, 1, DATE_SUB(NOW(3), INTERVAL 3 MONTH), NULL, 2);
INSERT INTO funds (name, description, category, goalAmount, isActive, allowNonMemberDonations, createdAtUtc, endDateUtc, projectId) VALUES
('Wesak Decorations Fund', 'Lanterns and lighting for the Vesak celebrations.', 'Event', 3500.00, 1, 1, DATE_SUB(NOW(3), INTERVAL 2 WEEK), '2027-05-25', 3);
INSERT INTO funds (name, description, category, goalAmount, isActive, allowNonMemberDonations, createdAtUtc, endDateUtc, projectId) VALUES
('Working Bee Supplies', 'Tools, gloves, and materials for working bee sessions.', 'General', 1200.00, 1, 1, DATE_SUB(NOW(3), INTERVAL 5 MONTH), NULL, 4);
INSERT INTO funds (name, description, category, goalAmount, isActive, allowNonMemberDonations, createdAtUtc, endDateUtc, projectId) VALUES
('New Buddha Statue Fund', 'Commissioning a new Buddha statue for the main shrine hall.', 'Building', 28000.00, 1, 1, DATE_SUB(NOW(3), INTERVAL 1 MONTH), NULL, 5);
INSERT INTO funds (name, description, category, goalAmount, isActive, allowNonMemberDonations, createdAtUtc, endDateUtc, projectId) VALUES
('Bodhi Puja (Bodhiya) Offerings', 'Online offerings for the Bodhi tree shrine — lamps, flowers, and shrine upkeep.', 'General', 4000.00, 1, 1, DATE_SUB(NOW(3), INTERVAL 2 MONTH), NULL, 6);
INSERT INTO funds (name, description, category, goalAmount, isActive, allowNonMemberDonations, createdAtUtc, endDateUtc, projectId) VALUES
('Sangika Dana (Alms for Monks)', 'Ongoing support for almsgiving to the resident Sangha.', 'General', NULL, 1, 1, DATE_SUB(NOW(3), INTERVAL 10 YEAR), NULL, NULL);
INSERT INTO funds (name, description, category, goalAmount, isActive, allowNonMemberDonations, createdAtUtc, endDateUtc, projectId) VALUES
('General Temple Fund', 'Unrestricted — goes wherever the need is greatest.', 'General', NULL, 1, 1, DATE_SUB(NOW(3), INTERVAL 10 YEAR), NULL, NULL);

INSERT INTO events (title, description, startUtc, endUtc, location, ticketPrice, capacity, openToPublic, isActive, linkedFundId) VALUES
('New Year Festival (Avurudu)', 'Sinhala & Tamil New Year celebrations — traditional games, food stalls, and cultural performances.', '2027-04-17 10:00:00', '2027-04-17 16:00:00', 'Dhamma Sarana Temple, 329-335 Greens Road, Keysborough', NULL, 400, true, true, NULL),
('Wesak Full Moon Poya', 'Celebrating the birth, enlightenment, and passing of the Buddha. Lantern lighting and Bodhi puja in the evening.', '2027-05-20 09:00:00', '2027-05-20 21:00:00', 'Dhamma Sarana Temple, 329-335 Greens Road, Keysborough', NULL, 500, true, true, 3),
('Poson Full Moon Poya', 'Commemorating the introduction of Buddhism to Sri Lanka by Arahat Mahinda.', '2027-06-18 08:00:00', '2027-06-18 20:00:00', 'Dhamma Sarana Temple, 329-335 Greens Road, Keysborough', NULL, 300, true, true, NULL),
('Esala Full Moon Poya', 'Commemorating the Buddha''s first sermon and the arrival of the Sacred Tooth Relic in Sri Lanka.', '2027-07-18 08:00:00', '2027-07-18 20:00:00', 'Dhamma Sarana Temple, 329-335 Greens Road, Keysborough', NULL, 300, true, true, NULL),
('Katina Pinkama', 'Annual robe offering ceremony marking the end of Vas (the rains retreat).', '2027-11-07 09:00:00', '2027-11-07 17:00:00', 'Dhamma Sarana Temple, 329-335 Greens Road, Keysborough', NULL, 400, true, true, 7);

INSERT INTO event_projects (eventId, projectId) VALUES
(1, 1),
(1, 5),
(2, 3),
(5, 6);

INSERT INTO event_registrations (eventId, memberId, attendeeName, attendeeEmail, attendeePhone, guestCount, status, registeredAtUtc, donationId) VALUES
(1, 1, 'Nimal Perera', 'nimal.perera@example.com', '0412 001 001', 4, 'Registered', DATE_SUB(NOW(3), INTERVAL 10 DAY), NULL),
(1, 4, 'Kumari Wickramasinghe', 'kumari.wickramasinghe@example.com', '0412 001 004', 2, 'Registered', DATE_SUB(NOW(3), INTERVAL 8 DAY), NULL),
(1, NULL, 'Roshan De Silva', 'roshan.desilva@example.com', '0433 555 001', 3, 'Registered', DATE_SUB(NOW(3), INTERVAL 6 DAY), NULL),
(2, 6, 'Priyantha Gunawardena', 'priyantha.gunawardena@example.com', '0412 001 006', 5, 'Registered', DATE_SUB(NOW(3), INTERVAL 5 DAY), NULL),
(2, 8, 'Asela Jayasuriya', 'asela.jayasuriya@example.com', '0412 001 008', 2, 'Registered', DATE_SUB(NOW(3), INTERVAL 4 DAY), NULL),
(3, 3, 'Sunil Fernando', 'sunil.fernando@example.com', '0412 001 003', 3, 'Registered', DATE_SUB(NOW(3), INTERVAL 9 DAY), NULL),
(4, 9, 'Dilani Bandara', 'dilani.bandara@example.com', '0412 001 009', 2, 'Registered', DATE_SUB(NOW(3), INTERVAL 7 DAY), NULL),
(5, 10, 'Chaminda Bandara', 'chaminda.bandara@example.com', '0412 001 010', 4, 'Registered', DATE_SUB(NOW(3), INTERVAL 3 DAY), NULL);

INSERT INTO contacts (firstName, lastName, email, phone, notes, createdAtUtc) VALUES
('Roshan', 'De Silva', 'roshan.desilva@example.com', '0433 555 001', 'Regular dana donor, not yet a registered member', DATE_SUB(NOW(3), INTERVAL 90 DAY)),
('SecureVue', 'Installations', 'accounts@securevue.example.com.au', '0433 555 002', 'CCTV supplier and installer for the temple grounds', DATE_SUB(NOW(3), INTERVAL 70 DAY)),
('Lanka', 'Stone Crafts', 'info@lankastonecrafts.example.com', '0433 555 003', 'Statue sculptor — commissioned for the new Buddha statue', DATE_SUB(NOW(3), INTERVAL 30 DAY)),
('Keysborough', 'Party Hire', 'bookings@keysboroughpartyhire.example.com', '0433 555 004', 'Marquees and seating for festival days', DATE_SUB(NOW(3), INTERVAL 50 DAY));

INSERT INTO donations (amount, currency, createdAtUtc, status, isRecurring, isAnonymous, notes, fundId, memberId, donorName, donorEmail, donorPhone, eventId) VALUES
(1000.00, 'aud', DATE_SUB(NOW(3), INTERVAL 100 DAY), 'Succeeded', false, false, NULL, 1, 1, 'Nimal Perera', 'nimal.perera@example.com', '0412 001 001', NULL),
(500.00, 'aud', DATE_SUB(NOW(3), INTERVAL 95 DAY), 'Succeeded', false, false, NULL, 1, 4, 'Kumari Wickramasinghe', 'kumari.wickramasinghe@example.com', '0412 001 004', NULL),
(250.00, 'aud', DATE_SUB(NOW(3), INTERVAL 90 DAY), 'Succeeded', false, false, NULL, 2, 3, 'Sunil Fernando', 'sunil.fernando@example.com', '0412 001 003', NULL),
(150.00, 'aud', DATE_SUB(NOW(3), INTERVAL 80 DAY), 'Succeeded', false, true, NULL, 7, NULL, 'Anonymous', 'anon@example.com', NULL, NULL),
(2000.00, 'aud', DATE_SUB(NOW(3), INTERVAL 75 DAY), 'Succeeded', false, false, 'Toward the new statue', 5, 9, 'Dilani Bandara', 'dilani.bandara@example.com', '0412 001 009', NULL),
(75.00, 'aud', DATE_SUB(NOW(3), INTERVAL 70 DAY), 'Succeeded', false, false, NULL, 7, NULL, 'Roshan De Silva', 'roshan.desilva@example.com', '0433 555 001', NULL),
(300.00, 'aud', DATE_SUB(NOW(3), INTERVAL 60 DAY), 'Succeeded', false, false, NULL, 6, 6, 'Priyantha Gunawardena', 'priyantha.gunawardena@example.com', '0412 001 006', NULL),
(120.00, 'aud', DATE_SUB(NOW(3), INTERVAL 55 DAY), 'Succeeded', false, false, NULL, 2, 8, 'Asela Jayasuriya', 'asela.jayasuriya@example.com', '0412 001 008', NULL),
(400.00, 'aud', DATE_SUB(NOW(3), INTERVAL 45 DAY), 'Succeeded', false, false, NULL, 1, 10, 'Chaminda Bandara', 'chaminda.bandara@example.com', '0412 001 010', NULL),
(50.00, 'aud', DATE_SUB(NOW(3), INTERVAL 40 DAY), 'Succeeded', false, false, NULL, 6, NULL, 'Roshan De Silva', 'roshan.desilva@example.com', '0433 555 001', NULL),
(800.00, 'aud', DATE_SUB(NOW(3), INTERVAL 35 DAY), 'Succeeded', false, false, 'In honour of parents'' Poya observance', 5, 4, 'Kumari Wickramasinghe', 'kumari.wickramasinghe@example.com', '0412 001 004', NULL),
(60.00, 'aud', DATE_SUB(NOW(3), INTERVAL 30 DAY), 'Succeeded', false, false, NULL, 4, 7, 'Malini Gunawardena', 'malini.gunawardena@example.com', '0412 001 007', NULL),
(220.00, 'aud', DATE_SUB(NOW(3), INTERVAL 25 DAY), 'Succeeded', false, false, NULL, 3, 1, 'Nimal Perera', 'nimal.perera@example.com', '0412 001 001', 2),
(180.00, 'aud', DATE_SUB(NOW(3), INTERVAL 20 DAY), 'Succeeded', false, false, NULL, 1, 3, 'Sunil Fernando', 'sunil.fernando@example.com', '0412 001 003', NULL),
(90.00, 'aud', DATE_SUB(NOW(3), INTERVAL 15 DAY), 'Succeeded', false, true, NULL, 7, NULL, 'Anonymous', 'anon2@example.com', NULL, NULL),
(500.00, 'aud', DATE_SUB(NOW(3), INTERVAL 10 DAY), 'Succeeded', false, false, 'Statue commission — second instalment', 5, 9, 'Dilani Bandara', 'dilani.bandara@example.com', '0412 001 009', NULL),
(65.00, 'aud', DATE_SUB(NOW(3), INTERVAL 4 DAY), 'Pending', false, false, NULL, 6, NULL, 'Roshan De Silva', 'roshan.desilva@example.com', '0433 555 001', NULL),
(40.00, 'aud', DATE_SUB(NOW(3), INTERVAL 2 DAY), 'Failed', false, false, 'Card declined', 8, NULL, 'Unknown Donor', 'failed@example.com', NULL, NULL);

INSERT INTO invoices (invoiceNumber, status, memberId, contactId, billToName, billToEmail, issueDate, dueDate, notes, fundId, projectId, stripePaymentLinkUrl, stripePaymentLinkId, paidByDonationId, createdAtUtc, sentAtUtc) VALUES
('INV-2026-0001', 'Sent', NULL, 2, 'SecureVue Installations', 'accounts@securevue.example.com.au', '2026-08-01', '2026-08-15', 'CCTV system — deposit invoice (8 cameras, NVR, cabling)', NULL, 2, NULL, NULL, NULL, DATE_SUB(NOW(3), INTERVAL 18 DAY), DATE_SUB(NOW(3), INTERVAL 17 DAY)),
('INV-2026-0002', 'Paid', NULL, 3, 'Lanka Stone Crafts', 'info@lankastonecrafts.example.com', '2026-07-10', '2026-07-24', 'Buddha statue — design and first carving instalment', NULL, 5, NULL, NULL, NULL, DATE_SUB(NOW(3), INTERVAL 40 DAY), DATE_SUB(NOW(3), INTERVAL 39 DAY));

INSERT INTO invoice_line_items (invoiceId, description, quantity, unitPrice) VALUES
(1, 'Outdoor CCTV camera (weatherproof)', 6, 280.00),
(1, 'Indoor CCTV camera', 2, 180.00),
(1, 'NVR unit and installation labour', 1, 1200.00),
(2, 'Buddha statue — design consultation', 1, 1500.00),
(2, 'Marble carving — first instalment', 1, 8000.00);

INSERT INTO expenses (description, category, amount, vendor, expenseDate, status, receiptUrl, projectId, fundId, submittedByUserId, approvedByUserId, createdAtUtc, approvedAtUtc) VALUES
('Timber, plaster, and paint for shrine hall', 'Maintenance', 8200.00, 'Bunnings Trade', '2026-07-20', 'Approved', NULL, 1, 1, 'demo-seed', 'demo-seed', DATE_SUB(NOW(3), INTERVAL 50 DAY), DATE_SUB(NOW(3), INTERVAL 48 DAY)),
('Classroom flooring — Dhamma school', 'Maintenance', 3600.00, 'Melbourne Flooring Co', '2026-08-05', 'Pending', NULL, 1, 1, 'demo-seed', NULL, DATE_SUB(NOW(3), INTERVAL 15 DAY), NULL),
('CCTV cameras and NVR unit', 'Maintenance', 1900.00, 'SecureVue Installations', '2026-08-01', 'Paid', NULL, 2, 2, 'demo-seed', 'demo-seed', DATE_SUB(NOW(3), INTERVAL 18 DAY), DATE_SUB(NOW(3), INTERVAL 16 DAY)),
('Vesak lanterns and fairy lights', 'Programs', 620.00, 'Little India Decorations', '2027-04-10', 'Pending', NULL, 3, 3, 'demo-seed', NULL, DATE_SUB(NOW(3), INTERVAL 5 DAY), NULL),
('Gloves, tools, and green waste disposal', 'Maintenance', 340.00, 'Bunnings Trade', '2026-06-14', 'Paid', NULL, 4, 4, 'demo-seed', 'demo-seed', DATE_SUB(NOW(3), INTERVAL 95 DAY), DATE_SUB(NOW(3), INTERVAL 93 DAY)),
('Buddha statue — design consultation', 'General', 1500.00, 'Lanka Stone Crafts', '2026-07-10', 'Paid', NULL, 5, 5, 'demo-seed', 'demo-seed', DATE_SUB(NOW(3), INTERVAL 40 DAY), DATE_SUB(NOW(3), INTERVAL 38 DAY)),
('Bodhi shrine paving and lighting', 'Maintenance', 1650.00, 'Garden & Grounds Melbourne', '2026-09-02', 'Approved', NULL, 6, 6, 'demo-seed', 'demo-seed', DATE_SUB(NOW(3), INTERVAL 25 DAY), DATE_SUB(NOW(3), INTERVAL 23 DAY));

INSERT INTO income_entries (source, description, amount, incomeDate, method, projectId, fundId, recordedByUserId, createdAtUtc) VALUES
('Cash collection — Poya day dana', 'Loose cash collected on Esala Poya', 380.00, '2026-07-29', 'Cash', NULL, 7, 'demo-seed', DATE_SUB(NOW(3), INTERVAL 22 DAY)),
('Buddhist Council of Victoria grant', 'Community facilities grant toward the renovation', 8000.00, '2026-06-01', 'Grant', 1, 1, 'demo-seed', DATE_SUB(NOW(3), INTERVAL 80 DAY)),
('Anonymous benefactor — bank transfer', 'Direct transfer toward the statue commission', 3000.00, '2026-08-02', 'BankTransfer', 5, 5, 'demo-seed', DATE_SUB(NOW(3), INTERVAL 17 DAY));

INSERT INTO meetings (title, type, status, scheduledAtUtc, location, agendaText, minutesText, minutesRecordedByUserId, minutesRecordedAtUtc, createdAtUtc) VALUES
('Temple Committee Meeting — September', 'Board', 'Scheduled', DATE_ADD(NOW(3), INTERVAL 14 DAY), 'Dhamma Sarana Temple, meeting room', '1. Renovation progress\n2. CCTV installation sign-off\n3. Wesak planning', NULL, NULL, NULL, DATE_SUB(NOW(3), INTERVAL 4 DAY)),
('Building Sub-Committee', 'Committee', 'Completed', DATE_SUB(NOW(3), INTERVAL 25 DAY), 'Dhamma Sarana Temple, meeting room', '1. Flooring quotes\n2. Timeline check', 'Reviewed classroom flooring quotes; Melbourne Flooring Co selected. Renovation remains on track for April 2027 completion.', 'demo-seed', DATE_SUB(NOW(3), INTERVAL 24 DAY), DATE_SUB(NOW(3), INTERVAL 30 DAY)),
('Working Bee — Grounds & Garden', 'Volunteer', 'Completed', DATE_SUB(NOW(3), INTERVAL 95 DAY), 'Dhamma Sarana Temple grounds', 'General grounds tidy-up ahead of Poson Poya.', 'Nine volunteers attended. Cleared garden beds, repainted the front fence, and cleaned the car park. Great turnout.', 'demo-seed', DATE_SUB(NOW(3), INTERVAL 94 DAY), DATE_SUB(NOW(3), INTERVAL 100 DAY)),
('Working Bee — Bodhi Shrine Paving', 'Volunteer', 'Completed', DATE_SUB(NOW(3), INTERVAL 23 DAY), 'Dhamma Sarana Temple, Bodhi tree area', 'Laying paving stones and setting up shrine lighting.', 'Paving completed around the Bodhi tree; lighting installed and tested ahead of the evening pujas.', 'demo-seed', DATE_SUB(NOW(3), INTERVAL 22 DAY), DATE_SUB(NOW(3), INTERVAL 27 DAY)),
('General Meeting — Annual Dana Report', 'General', 'Completed', DATE_SUB(NOW(3), INTERVAL 60 DAY), 'Dhamma Sarana Temple, main hall', '1. Treasurer report\n2. Dhamma school update\n3. General business', 'Treasurer reported strong fund balances across all active projects. Daham Pasala enrolment has grown to 4 regular students this term. No further business raised.', 'demo-seed', DATE_SUB(NOW(3), INTERVAL 59 DAY), DATE_SUB(NOW(3), INTERVAL 65 DAY));

INSERT INTO meeting_attendees (meetingId, memberId, name, attended) VALUES
(2, 4, 'Kumari Wickramasinghe', true),
(2, 1, 'Nimal Perera', true),
(2, 9, 'Dilani Bandara', false),
(3, 10, 'Chaminda Bandara', true),
(3, 3, 'Sunil Fernando', true),
(3, 6, 'Priyantha Gunawardena', true),
(4, 1, 'Nimal Perera', true),
(4, 7, 'Malini Gunawardena', true),
(5, 4, 'Kumari Wickramasinghe', true),
(5, 8, 'Asela Jayasuriya', true);

INSERT INTO program_levels (name, sortOrder, isActive) VALUES
('Prep', 0, true),
('Year 1', 1, true),
('Year 2', 2, true),
('Year 3', 3, true),
('Year 4', 4, true),
('Year 5', 5, true),
('Year 6', 6, true),
('Year 7', 7, true),
('Year 8', 8, true),
('Year 9', 9, true),
('Year 10', 10, true),
('Year 11', 11, true),
('Year 12', 12, true);

INSERT INTO program_terms (name, startDate, endDate, feePerChild, isOpenForRegistration, isActive, createdAtUtc) VALUES
('2027 Daham Pasala Year', '2027-02-01', '2027-12-17', 35.00, true, true, DATE_SUB(NOW(3), INTERVAL 35 DAY));

INSERT INTO sibling_discount_tiers (childPosition, discountPercent) VALUES
(1, 0),
(2, 10),
(3, 25),
(4, 50);

INSERT INTO program_registration_batches (programTermId, householdId, registeredByMemberId, totalAmount, status, stripePaymentIntentId, createdAtUtc, paidAtUtc) VALUES
(1, 1, 1, 66.50, 'Paid', 'pi_seed_perera', DATE_SUB(NOW(3), INTERVAL 30 DAY), DATE_SUB(NOW(3), INTERVAL 30 DAY)),
(1, 2, 3, 35.00, 'Paid', 'pi_seed_fernando', DATE_SUB(NOW(3), INTERVAL 28 DAY), DATE_SUB(NOW(3), INTERVAL 28 DAY)),
(1, 3, 4, 35.00, 'Paid', 'pi_seed_wickramasinghe', DATE_SUB(NOW(3), INTERVAL 25 DAY), DATE_SUB(NOW(3), INTERVAL 25 DAY)),
(1, 4, 6, 92.75, 'Paid', 'pi_seed_gunawardena', DATE_SUB(NOW(3), INTERVAL 22 DAY), DATE_SUB(NOW(3), INTERVAL 22 DAY)),
(1, 5, 8, 35.00, 'Paid', 'pi_seed_jayasuriya', DATE_SUB(NOW(3), INTERVAL 18 DAY), DATE_SUB(NOW(3), INTERVAL 18 DAY));

INSERT INTO program_registration_children (batchId, programTermId, firstName, lastName, dateOfBirth, programGroup, childPositionInFamily, baseFee, discountPercentApplied, feeCharged) VALUES
(1, 1, 'Sachini', 'Perera', '2018-05-14', 'Year 3', 1, 35.00, 0, 35.00),
(1, 1, 'Kavindu', 'Perera', '2020-08-01', 'Year 1', 2, 35.00, 10, 31.50),
(2, 1, 'Tharindu', 'Fernando', '2016-09-03', 'Year 5', 1, 35.00, 0, 35.00),
(3, 1, 'Nethmi', 'Wickramasinghe', '2019-02-21', 'Year 2', 1, 35.00, 0, 35.00),
(4, 1, 'Ravindu', 'Gunawardena', '2017-11-09', 'Year 4', 1, 35.00, 0, 35.00),
(4, 1, 'Sanduni', 'Gunawardena', '2019-06-15', 'Year 2', 2, 35.00, 10, 31.50),
(4, 1, 'Dinuka', 'Gunawardena', '2021-03-10', 'Prep', 3, 35.00, 25, 26.25),
(5, 1, 'Amaya', 'Jayasuriya', '2019-09-22', 'Year 2', 1, 35.00, 0, 35.00);

-- Create the enrolled-student records (what the payment webhook does when a real Stripe payment succeeds)
INSERT INTO program_participants (firstName, lastName, dateOfBirth, programGroup, allergiesOrNotes, parentContactEmail, parentContactPhone, enrolledDateUtc, isActive, householdId)
SELECT c.firstName, c.lastName, c.dateOfBirth, c.programGroup, NULL, m.email, m.phone, b.createdAtUtc, 1, b.householdId
FROM program_registration_children c
JOIN program_registration_batches b ON b.id = c.batchId
JOIN members m ON m.id = b.registeredByMemberId;

-- Link each registration child back to its participant record
UPDATE program_registration_children c
JOIN program_registration_batches b ON b.id = c.batchId
JOIN program_participants p ON p.householdId = b.householdId AND p.firstName = c.firstName AND p.lastName = c.lastName AND p.dateOfBirth = c.dateOfBirth
SET c.programParticipantId = p.id;

INSERT INTO enrolment_fee_schedules (programTermId, membershipFee, activityFeePerChild, activityFeeMultiChildTotal) VALUES
(1, 200.00, 40.00, 80.00);

INSERT INTO program_classes (name, schoolType, sortOrder, isActive) VALUES
('Dhamma Class A (Prep - Year 2)', 'Dhamma', 1, true),
('Dhamma Class B (Year 3 - Year 5)', 'Dhamma', 2, true),
('Dhamma Class C (Year 6 - Year 8)', 'Dhamma', 3, true),
('Dhamma Class D (Year 9 - Year 12)', 'Dhamma', 4, true),
('Sinhala Beginners', 'Sinhala', 1, true),
('Sinhala Intermediate', 'Sinhala', 2, true);

INSERT INTO program_enrolments (programTermId, status, householdId, contactId, guardian1Name, guardian1Phone, guardian1Email, guardian2Name, guardian2Phone, guardian2Email, homeAddress, suburb, postcode, emergencyContactName, emergencyContactMobile, emergencyContactRelationship, agreementAccepted, agreementName, agreementDate, membershipNumber, membershipFeePaid, membershipFeePaidDate, activityFeePaid, activityFeePaidDate, officeComment, createdAtUtc) VALUES
(1, 'Approved', 1, NULL, 'Chandrika Perera', '0412 001 002', 'chandrika.perera@example.com', 'Nimal Perera', '0412 001 001', 'nimal.perera@example.com', '12 Lotus Cl', 'Keysborough', '3173', 'Kamala Jayawardena', '0413 555 101', 'Aunt', true, 'Chandrika Perera', '2026-11-02', 'M-1001', true, '2026-11-02', true, '2026-11-02', 'Paid in cash at the office.', DATE_SUB(NOW(3), INTERVAL 14 DAY)),
(1, 'Approved', 2, NULL, 'Sunil Fernando', '0412 001 003', 'sunil.fernando@example.com', NULL, NULL, NULL, '45 Springvale Rd', 'Dandenong', '3175', 'Priyantha Silva', '0413 555 102', 'Family friend', true, 'Sunil Fernando', '2026-11-03', 'M-1002', true, '2026-11-03', false, NULL, 'Activity fee to be paid at first class.', DATE_SUB(NOW(3), INTERVAL 13 DAY)),
(1, 'Submitted', 4, NULL, 'Malini Gunawardena', '0412 001 007', 'malini.gunawardena@example.com', 'Priyantha Gunawardena', '0412 001 006', 'priyantha.gunawardena@example.com', '21 Cheltenham Rd', 'Noble Park', '3174', 'Mala Rathnayake', '0413 555 103', 'Neighbour', true, 'Malini Gunawardena', '2026-11-05', NULL, false, NULL, false, NULL, NULL, DATE_SUB(NOW(3), INTERVAL 11 DAY)),
(1, 'Submitted', NULL, NULL, 'Anoma Dissanayake', '0414 222 333', 'anoma.d@example.com', 'Rohan Dissanayake', '0414 222 334', NULL, '9 Banksia St', 'Dandenong North', '3175', 'Sampath Kumara', '0413 555 104', 'Uncle', true, 'Anoma Dissanayake', '2026-11-09', NULL, false, NULL, false, NULL, 'New family, not yet a temple member.', DATE_SUB(NOW(3), INTERVAL 8 DAY));

INSERT INTO program_enrolment_children (programEnrolmentId, position, enrolDhammaSchool, enrolSinhalaSchool, studentStatus, givenNames, familyName, dateOfBirth, gender, daySchoolName, yearLevel, residentialStatus, residentialStatusOther, sinhalaCurrentlyEnrolledElsewhere, sinhalaCurrentSchool, sinhalaEverEnrolledElsewhere, sinhalaPreviousSchool, hasMedicalCondition, medicalCondition, medicalPlanAttached, onMedication, medicationDetails, consentEvents, consentPhotos, dhammaSchoolClass, sinhalaSchoolClass) VALUES
(1, 1, true, false, 'Existing', 'Sachini', 'Perera', '2018-05-14', 'Female', 'Keysborough Primary School', 'Year 3', 'Australian / NZ citizen', NULL, NULL, NULL, NULL, NULL, false, NULL, false, false, NULL, true, true, 'Dhamma Class B (Year 3 - Year 5)', NULL),
(1, 2, true, true, 'Existing', 'Kavindu', 'Perera', '2020-08-01', 'Male', 'Keysborough Primary School', 'Year 1', 'Australian / NZ citizen', NULL, false, NULL, false, NULL, true, 'Asthma', true, true, 'Ventolin as needed', true, true, 'Dhamma Class A (Prep - Year 2)', 'Sinhala Beginners'),
(2, 1, true, false, 'Existing', 'Tharindu', 'Fernando', '2016-09-03', 'Male', 'Dandenong Primary School', 'Year 5', 'Australian / NZ citizen', NULL, NULL, NULL, NULL, NULL, false, NULL, false, false, NULL, true, false, 'Dhamma Class B (Year 3 - Year 5)', NULL),
(3, 1, true, false, 'Existing', 'Ravindu', 'Gunawardena', '2017-11-09', 'Male', 'Noble Park Primary School', 'Year 4', 'Australian / NZ citizen', NULL, NULL, NULL, NULL, NULL, false, NULL, false, false, NULL, true, true, NULL, NULL),
(3, 2, true, false, 'Existing', 'Sanduni', 'Gunawardena', '2019-06-15', 'Female', 'Noble Park Primary School', 'Year 2', 'Australian / NZ citizen', NULL, NULL, NULL, NULL, NULL, true, 'Peanut allergy', true, false, NULL, true, true, NULL, NULL),
(3, 3, true, false, 'New', 'Dinuka', 'Gunawardena', '2021-03-10', 'Male', 'Noble Park Primary School', 'Prep', 'Australian / NZ citizen', NULL, NULL, NULL, NULL, NULL, false, NULL, false, false, NULL, true, true, NULL, NULL),
(4, 1, false, true, 'New', 'Hasini', 'Dissanayake', '2015-01-27', 'Female', 'Dandenong North Primary School', 'Year 6', 'Permanent resident', NULL, false, NULL, true, 'Sri Lankan Community Language School', false, NULL, false, false, NULL, true, true, NULL, 'Sinhala Intermediate');

-- Add every enrolled family's parents/guardians to a notification group
INSERT INTO notification_groups (name, description, createdAtUtc) VALUES
('Daham Pasala (Sunday Dhamma School) families - 2027 Daham Pasala Year', 'Parents and guardians enrolled for 2027 Daham Pasala Year. Refreshed from enrolment forms.', NOW(3));

INSERT INTO notification_group_recipients (notificationGroupId, memberId, contactId, email, phone, displayName)
SELECT g.id, NULL, NULL, r.email, r.phone, r.name
FROM notification_groups g,
(
  SELECT guardian1Name AS name, guardian1Email AS email, guardian1Phone AS phone FROM program_enrolments
  UNION
  SELECT guardian2Name, guardian2Email, guardian2Phone FROM program_enrolments WHERE guardian2Name IS NOT NULL
) r
WHERE g.name LIKE 'Daham Pasala%families%' AND (r.email IS NOT NULL OR r.phone IS NOT NULL);

-- ============================================================================
-- Done. Refresh the admin console - Overview, Projects, Funds, Members &
-- Households, Donation Ledger, Finance, Events, Meetings and the Sunday School
-- tabs should all show data for Dhamma Sarana Temple. Double-check the Vesak
-- and Katina Pinkama dates in the Events tab before publicising them.
-- ============================================================================
-- ---------------------------------------------------------------------------
-- News and notices shown on the public News page (paraphrased from the temple's current website).
-- Safe to re-run: it replaces the news_posts table contents.
-- ---------------------------------------------------------------------------
DELETE FROM news_posts;
INSERT INTO news_posts (category, title, body, imageUrl, publishedOn, isPublished, createdAtUtc) VALUES
('News', 'Dhamma talks during the 2024 rains retreat',
 'A series of Dhamma talks was held throughout the rains retreat, together with a series of pujas for the 28 Buddhas.',
 NULL, '2024-07-01', 1, UTC_TIMESTAMP(3)),
('News', 'Covid-19 assistance for Dehiattakandiya Base Hospital',
 'The Buddhist Sri Lankan Association of Victoria provided Covid-19 assistance to Dehiattakandiya Base Hospital in Sri Lanka, delivered through AUSLMAT.',
 NULL, '2021-12-15', 1, UTC_TIMESTAMP(3)),
('News', 'Non-rebreather masks donated to Ragama Teaching Hospital',
 'Non-rebreather masks were donated to Ragama Teaching Hospital using temple funds and money from another source, delivered through AUSLMAT.',
 NULL, '2021-09-01', 1, UTC_TIMESTAMP(3)),
('News', 'Funding from Dhamma Sarana Vihara to combat Covid-19 in Sri Lanka',
 'A ventilator (Airvo) funded by the Association was handed to Chilaw Hospital. The remaining AUD 312 went toward masks for the Kalubowila and Ragama hospitals, which urgently needed them.',
 NULL, '2021-08-16', 1, UTC_TIMESTAMP(3)),
('News', 'The temple and Sunday School made highly secure',
 'A $130,700 Safer Community grant paid for a main gate, perimeter fencing, CCTV, security lamps and a public address system. The new automated gate can be locked at night.',
 'https://dhammasarana.org.au/wp-content/uploads/2021/06/IMG_2783.jpg', '2021-05-15', 1, UTC_TIMESTAMP(3)),
('Notice', 'Waste management: let us keep our temple clean',
 'Please take your leftover offerings and rubbish with you when you leave.',
 NULL, NULL, 1, UTC_TIMESTAMP(3)),
('Notice', 'Message to all devotees',
 'Personal fundraising on the temple''s behalf is not allowed. Anyone organising an event or fundraiser for the temple should go through the Treasurer or a Committee Member, and contributions go to the nominated BSAV bank account.',
 NULL, NULL, 1, UTC_TIMESTAMP(3)),
('Notice', 'No recording or broadcasting of social media activity',
 'Recording or broadcasting social media activity on the temple premises is not allowed without authorisation.',
 NULL, NULL, 1, UTC_TIMESTAMP(3));


-- ============================================================================
-- Part 2: test accounts
-- ============================================================================
INSERT INTO users (id, email, passwordHash, fullName, isActive, failedAccessCount, createdAtUtc) VALUES
  (UUID(), 'support@pixelsoft.com.au', '$2b$11$TbUVqtgZXWBUlvch.94vp.kdGJcIHdtdBmZaFnC3U4B78y63ipfi6', 'Pixelsoft Support', 1, 0, UTC_TIMESTAMP(3)),
  (UUID(), 'parent.test@example.org',  '$2b$11$SwCDiP.ArgIXho.7VY.mz.H28dWh5HV1Ulz60FmTxo/NhNgZ9FVYy', 'Nimal Perera',      1, 0, UTC_TIMESTAMP(3)),
  (UUID(), 'staff.test@example.org',   '$2b$11$A0yTkoTNpHE3koJjB8784uc48Bu8ePlbhRYieSjce049kNVfRc7Z6', 'Test Staff',        1, 0, UTC_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE passwordHash = VALUES(passwordHash), fullName = VALUES(fullName), isActive = 1, failedAccessCount = 0, lockoutEndUtc = NULL;

DELETE FROM user_roles WHERE userId IN (SELECT id FROM users WHERE email IN ('support@pixelsoft.com.au','parent.test@example.org','staff.test@example.org'));

INSERT INTO user_roles (userId, role) SELECT id, 'Member' FROM users WHERE email IN ('support@pixelsoft.com.au','parent.test@example.org','staff.test@example.org');
INSERT INTO user_roles (userId, role) SELECT id, 'Admin' FROM users WHERE email = 'support@pixelsoft.com.au';
INSERT INTO user_roles (userId, role) SELECT id, r.role FROM users u JOIN (SELECT 'Secretary' AS role UNION ALL SELECT 'Treasurer' UNION ALL SELECT 'ProgramCoordinator') r WHERE u.email = 'staff.test@example.org';

-- Link the parent login to member Nimal Perera (household: Perera Family)
UPDATE members SET applicationUserId = (SELECT id FROM users WHERE email = 'parent.test@example.org') WHERE email = 'nimal.perera@example.com';
UPDATE users SET memberId = (SELECT id FROM members WHERE email = 'nimal.perera@example.com') WHERE email = 'parent.test@example.org';
